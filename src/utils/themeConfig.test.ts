import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCENT_PRESETS,
  buildThemeCssVars,
  DEFAULT_THEME,
  FONT_PRESETS,
  getAccentPreset,
  getFontPreset,
  normalizeThemePreferences,
} from './themeConfig';

test('theme catalog includes Indigo, Emerald, Amber, Cobalt, Rose, and Slate presets with full palettes', () => {
  const ids = ACCENT_PRESETS.map((p) => p.id);
  for (const required of ['cobalt', 'indigo', 'emerald', 'amber', 'rose', 'slate'] as const) {
    assert.ok(ids.includes(required), `Missing accent preset: ${required}`);
    const preset = getAccentPreset(required);
    assert.match(preset.palette[700], /^#[0-9a-f]{6}$/i);
    assert.match(preset.palette[800], /^#[0-9a-f]{6}$/i);
    assert.match(preset.palette[400], /^#[0-9a-f]{6}$/i);
  }
  assert.ok(FONT_PRESETS.length >= 4);
});

test('normalizeThemePreferences falls back safely on invalid or partial inputs', () => {
  assert.deepEqual(normalizeThemePreferences(null), DEFAULT_THEME);
  assert.deepEqual(normalizeThemePreferences({ accentId: 'unknown', fontId: 'bad' }), DEFAULT_THEME);
  assert.deepEqual(normalizeThemePreferences({ accentId: 'emerald', fontId: 'editorial' }), {
    accentId: 'emerald',
    fontId: 'editorial',
  });
  assert.deepEqual(normalizeThemePreferences({ accentId: 'amber' }), {
    accentId: 'amber',
    fontId: DEFAULT_THEME.fontId,
  });
});

test('buildThemeCssVars maps accent tokens and font stacks cleanly', () => {
  const vars = buildThemeCssVars({ accentId: 'indigo', fontId: 'grotesk' });
  assert.equal(vars['--color-blue-700'], getAccentPreset('indigo').palette[700]);
  assert.equal(vars['--color-blue-400'], getAccentPreset('indigo').palette[400]);
  assert.equal(vars['--app-font-display'], getFontPreset('grotesk').displayStack);
  assert.equal(vars['--app-font-sans'], getFontPreset('grotesk').sansStack);
});
