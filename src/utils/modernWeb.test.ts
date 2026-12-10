import test from 'node:test';
import assert from 'node:assert/strict';
import {
  maskExpressionTags,
  restoreExpressionTags,
  runWithViewTransition,
  tryBrowserBuiltinTranslate,
  yieldToMain,
  type BuiltinTranslatorConstructor,
} from './modernWeb';

test('maskExpressionTags and restoreExpressionTags preserve inline tags verbatim', () => {
  const script = '[thoughtful] Every second counts. [short pause] What happens next?';
  const { masked, tags } = maskExpressionTags(script);
  assert.deepEqual(tags, ['[thoughtful]', '[short pause]']);
  assert.ok(masked.includes('[[TAG_0]]'));
  assert.ok(masked.includes('[[TAG_1]]'));

  const translated = '[[TAG_0]] 每一秒都很重要。 [[ TAG_1 ]] 接下来会发生什么？';
  const restored = restoreExpressionTags(translated, tags);
  assert.equal(
    restored,
    '[thoughtful] 每一秒都很重要。 [short pause] 接下来会发生什么？'
  );
});

test('yieldToMain resolves cleanly with and without global scheduler.yield', async () => {
  const g = globalThis as unknown as {
    scheduler?: { yield?: () => Promise<void> };
  };
  const prevScheduler = g.scheduler;
  let usedSchedulerYield = false;
  try {
    g.scheduler = {
      yield: async () => {
        usedSchedulerYield = true;
      },
    };
    await yieldToMain();
    assert.equal(usedSchedulerYield, true);

    g.scheduler = undefined;
    await yieldToMain();
  } finally {
    g.scheduler = prevScheduler;
  }
});

test('runWithViewTransition executes update callback safely outside browser DOM', () => {
  let called = false;
  runWithViewTransition(() => {
    called = true;
  });
  assert.equal(called, true);
});

test('tryBrowserBuiltinTranslate uses global Translator with identical options and restores tags', async () => {
  const g = globalThis as typeof globalThis & {
    Translator?: BuiltinTranslatorConstructor;
  };
  const prevTranslator = g.Translator;
  let availabilityOpts: { sourceLanguage: string; targetLanguage: string } | null = null;
  let createOpts: { sourceLanguage: string; targetLanguage: string } | null = null;
  let destroyed = false;

  try {
    g.Translator = {
      async availability(opts) {
        availabilityOpts = { ...opts };
        return 'available';
      },
      async create(opts) {
        createOpts = {
          sourceLanguage: opts.sourceLanguage,
          targetLanguage: opts.targetLanguage,
        };
        return {
          async translate(input: string) {
            return input.replace('Hello world', '你好世界');
          },
          destroy() {
            destroyed = true;
          },
        };
      },
    };

    const result = await tryBrowserBuiltinTranslate({
      text: '[warm] Hello world',
      title: 'Hello world',
      sourceLanguage: 'en',
      targetLanguage: 'zh',
    });

    assert.ok(result);
    assert.equal(result.engine, 'chrome-builtin-translator');
    assert.equal(result.translatedText, '[warm] 你好世界');
    assert.equal(result.translatedTitle, '你好世界');
    assert.deepEqual(availabilityOpts, { sourceLanguage: 'en', targetLanguage: 'zh' });
    assert.deepEqual(createOpts, availabilityOpts);
    assert.equal(destroyed, true);
  } finally {
    g.Translator = prevTranslator;
  }
});

test('tryBrowserBuiltinTranslate returns null when Translator reports unavailable', async () => {
  const g = globalThis as typeof globalThis & {
    Translator?: BuiltinTranslatorConstructor;
  };
  const prevTranslator = g.Translator;
  try {
    g.Translator = {
      async availability() {
        return 'unavailable';
      },
      async create() {
        throw new Error('should not be called when unavailable');
      },
    };
    const result = await tryBrowserBuiltinTranslate({
      text: 'Hello',
      sourceLanguage: 'en',
      targetLanguage: 'zh',
    });
    assert.equal(result, null);
  } finally {
    g.Translator = prevTranslator;
  }
});
