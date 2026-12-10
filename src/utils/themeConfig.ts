import { buildAveslutionIconSvg } from './brandLogo';

export type AccentPresetId = 'cobalt' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate';
export type FontPresetId = 'modern' | 'inter' | 'editorial' | 'grotesk';

export interface AccentPalette {
  50: string;
  200: string;
  400: string;
  600: string;
  700: string;
  800: string;
  900: string;
}

export interface AccentPreset {
  id: AccentPresetId;
  label: string;
  description: string;
  swatchHex: string;
  highlightHex: string;
  palette: AccentPalette;
}

export interface FontPreset {
  id: FontPresetId;
  label: string;
  pairingLabel: string;
  description: string;
  displayStack: string;
  sansStack: string;
}

export interface ThemePreferences {
  accentId: AccentPresetId;
  fontId: FontPresetId;
}

export const THEME_STORAGE_KEY = 'aveslution_voice_theme_v1';

export const DEFAULT_THEME: ThemePreferences = {
  accentId: 'cobalt',
  fontId: 'modern',
};

export const ACCENT_PRESETS: AccentPreset[] = [
  {
    id: 'cobalt',
    label: 'Cobalt',
    description: 'Precision studio blue (default)',
    swatchHex: '#1d4ed8',
    highlightHex: '#60a5fa',
    palette: {
      50: '#eff6ff',
      200: '#bfdbfe',
      400: '#60a5fa',
      600: '#2563eb',
      700: '#1d4ed8',
      800: '#1e40af',
      900: '#1e3a8a',
    },
  },
  {
    id: 'indigo',
    label: 'Indigo',
    description: 'Deep creative studio indigo',
    swatchHex: '#4338ca',
    highlightHex: '#818cf8',
    palette: {
      50: '#eef2ff',
      200: '#c7d2fe',
      400: '#818cf8',
      600: '#4f46e5',
      700: '#4338ca',
      800: '#3730a3',
      900: '#312e81',
    },
  },
  {
    id: 'emerald',
    label: 'Emerald',
    description: 'Calm, natural acoustic green',
    swatchHex: '#047857',
    highlightHex: '#34d399',
    palette: {
      50: '#ecfdf5',
      200: '#a7f3d0',
      400: '#34d399',
      600: '#059669',
      700: '#047857',
      800: '#065f46',
      900: '#064e3b',
    },
  },
  {
    id: 'amber',
    label: 'Amber',
    description: 'Warm analog broadcast gold',
    swatchHex: '#b45309',
    highlightHex: '#fbbf24',
    palette: {
      50: '#fffbeb',
      200: '#fde68a',
      400: '#fbbf24',
      600: '#d97706',
      700: '#b45309',
      800: '#92400e',
      900: '#78350f',
    },
  },
  {
    id: 'rose',
    label: 'Rose',
    description: 'Bold editorial crimson accent',
    swatchHex: '#be123c',
    highlightHex: '#fb7185',
    palette: {
      50: '#fff1f2',
      200: '#fecdd3',
      400: '#fb7185',
      600: '#e11d48',
      700: '#be123c',
      800: '#9f1239',
      900: '#881337',
    },
  },
  {
    id: 'slate',
    label: 'Slate',
    description: 'Minimal monochrome studio graphite',
    swatchHex: '#334155',
    highlightHex: '#94a3b8',
    palette: {
      50: '#f8fafc',
      200: '#cbd5e1',
      400: '#94a3b8',
      600: '#475569',
      700: '#334155',
      800: '#1e293b',
      900: '#0f172a',
    },
  },
];

export const FONT_PRESETS: FontPreset[] = [
  {
    id: 'modern',
    label: 'Modern Sans',
    pairingLabel: 'Plus Jakarta Sans & DM Sans',
    description: 'Balanced studio geometry with crisp readability',
    displayStack: '"Plus Jakarta Sans", "Noto Sans SC", system-ui, -apple-system, sans-serif',
    sansStack: '"DM Sans", "Noto Sans SC", system-ui, -apple-system, sans-serif',
  },
  {
    id: 'inter',
    label: 'Inter Swiss',
    pairingLabel: 'Inter',
    description: 'High-precision minimalist interface typography',
    displayStack: '"Inter", "Noto Sans SC", system-ui, -apple-system, sans-serif',
    sansStack: '"Inter", "Noto Sans SC", system-ui, -apple-system, sans-serif',
  },
  {
    id: 'editorial',
    label: 'Editorial Serif',
    pairingLabel: 'Newsreader & Source Sans 3',
    description: 'Warm literary headings paired with clean body text',
    displayStack: '"Newsreader", "Noto Serif SC", Georgia, serif',
    sansStack: '"Source Sans 3", "Noto Sans SC", system-ui, -apple-system, sans-serif',
  },
  {
    id: 'grotesk',
    label: 'Tech Grotesk',
    pairingLabel: 'Space Grotesk & IBM Plex Sans',
    description: 'Expressive hardware-inspired audio studio character',
    displayStack: '"Space Grotesk", "Noto Sans SC", system-ui, -apple-system, sans-serif',
    sansStack: '"IBM Plex Sans", "Noto Sans SC", system-ui, -apple-system, sans-serif',
  },
];

const ACCENT_IDS = new Set<string>(ACCENT_PRESETS.map((p) => p.id));
const FONT_IDS = new Set<string>(FONT_PRESETS.map((p) => p.id));

export function getAccentPreset(id: AccentPresetId): AccentPreset {
  return ACCENT_PRESETS.find((p) => p.id === id) ?? ACCENT_PRESETS[0];
}

export function getFontPreset(id: FontPresetId): FontPreset {
  return FONT_PRESETS.find((p) => p.id === id) ?? FONT_PRESETS[0];
}

export function normalizeThemePreferences(input: unknown): ThemePreferences {
  if (!input || typeof input !== 'object') {
    return { ...DEFAULT_THEME };
  }
  const obj = input as { accentId?: unknown; fontId?: unknown };
  const accentId: AccentPresetId =
    typeof obj.accentId === 'string' && ACCENT_IDS.has(obj.accentId)
      ? (obj.accentId as AccentPresetId)
      : DEFAULT_THEME.accentId;
  const fontId: FontPresetId =
    typeof obj.fontId === 'string' && FONT_IDS.has(obj.fontId)
      ? (obj.fontId as FontPresetId)
      : DEFAULT_THEME.fontId;
  return { accentId, fontId };
}

export function buildThemeCssVars(prefs: ThemePreferences): Record<string, string> {
  const accent = getAccentPreset(prefs.accentId);
  const font = getFontPreset(prefs.fontId);
  return {
    '--color-blue-50': accent.palette[50],
    '--color-blue-200': accent.palette[200],
    '--color-blue-400': accent.palette[400],
    '--color-blue-600': accent.palette[600],
    '--color-blue-700': accent.palette[700],
    '--color-blue-800': accent.palette[800],
    '--color-blue-900': accent.palette[900],
    '--app-font-display': font.displayStack,
    '--app-font-sans': font.sansStack,
  };
}

export function loadSavedTheme(): ThemePreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_THEME };
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_THEME };
    return normalizeThemePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_THEME };
  }
}

export function saveThemePreferences(prefs: ThemePreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function syncDocumentThemeColor(hexColor: string): void {
  if (typeof document === 'undefined') return;
  let meta = document.getElementById('app-theme-color') as HTMLMetaElement | null;
  if (!meta) {
    meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
  }
  if (meta) {
    meta.content = hexColor;
  }
}

export function applyThemeToDocument(prefs: ThemePreferences, isLanding = false): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const vars = buildThemeCssVars(prefs);
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
  root.dataset.accent = prefs.accentId;
  root.dataset.font = prefs.fontId;

  const accent = getAccentPreset(prefs.accentId);
  syncDocumentThemeColor(isLanding ? '#080D18' : accent.swatchHex);

  const favicon = document.getElementById('app-favicon') as HTMLLinkElement | null;
  if (favicon) {
    const svg = buildAveslutionIconSvg(accent.highlightHex);
    favicon.href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
}
