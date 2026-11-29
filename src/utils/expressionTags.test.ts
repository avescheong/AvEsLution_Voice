import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoTagScriptOffline,
  buildOfflineProsodySegments,
  buildTaggedSpeechParts,
  countExpressionTags,
  EXPRESSION_TAG_CATEGORIES,
  EXPRESSION_TAGS,
  hasExpressionTags,
  removeExpressionTagAtIndex,
  stripExpressionTags,
  tokenizeScriptWithTags,
} from './expressionTags';

test('tokenizeScriptWithTags, stripExpressionTags, and removeExpressionTagAtIndex handle categorized tags cleanly', () => {
  const script =
    '[thoughtful] Why did the loop freeze? [chuckles] Because of while True! [dramatic pause] [whisper] Press Control C.';
  assert.equal(hasExpressionTags(script), true);
  assert.equal(countExpressionTags(script), 4);

  const tokens = tokenizeScriptWithTags(script);
  const tagTokens = tokens.filter((t) => t.type === 'tag');
  assert.deepEqual(
    tagTokens.map((t) => t.tagId),
    ['thoughtful', 'chuckles', 'dramatic pause', 'whisper']
  );
  assert.deepEqual(
    tagTokens.map((t) => t.category),
    ['tone', 'reaction', 'pacing', 'tone']
  );

  // Remove only the 2nd tag ([chuckles], ordinal 1)
  const afterSingleRemove = removeExpressionTagAtIndex(script, 1);
  assert.equal(countExpressionTags(afterSingleRemove), 3);
  assert.ok(!afterSingleRemove.includes('[chuckles]'));
  assert.ok(afterSingleRemove.includes('[thoughtful]'));
  assert.ok(afterSingleRemove.includes('[dramatic pause]'));

  const stripped = stripExpressionTags(script);
  assert.equal(
    stripped,
    'Why did the loop freeze? Because of while True! Press Control C.'
  );
  assert.equal(hasExpressionTags(stripped), false);

  // Every category has curated tags with hints and total palette has 30 tags
  assert.equal(EXPRESSION_TAGS.length, 30);
  assert.equal(EXPRESSION_TAG_CATEGORIES.length, 3);
  for (const cat of EXPRESSION_TAG_CATEGORIES) {
    const matches = EXPRESSION_TAGS.filter((t) => t.category === cat.id);
    assert.ok(matches.length >= 7, `Expected >=7 tags in category ${cat.id}`);
    assert.ok(matches.every((t) => t.hint.length > 10));
  }

  const expandedSample =
    '[tender] Hold fast to kindness. [deep breath] [awe] Look at how far we came. [speeds up] Let us build now. [softly fades] Quietly rest.';
  const expandedTokens = tokenizeScriptWithTags(expandedSample).filter((t) => t.type === 'tag');
  assert.deepEqual(
    expandedTokens.map((t) => t.tagId),
    ['tender', 'deep breath', 'awe', 'speeds up', 'softly fades']
  );
});

test('buildTaggedSpeechParts emits natural acting-director cues with zero raw XML tokens', () => {
  const parts = buildTaggedSpeechParts({
    text: '[thoughtful] Let us check the loop. [chuckles] That froze fast! [dramatic pause] [whisper] Press Control C.',
    language: 'en',
    baseStyleInstruction: 'Warm conversational host',
  });

  assert.equal(parts.length, 3);
  assert.ok(parts[0].styleInstruction.includes('thoughtful'));
  assert.ok(parts[1].styleInstruction.toLowerCase().includes('chuckle'));
  assert.ok(!parts[1].text.includes('<laugh>'), 'Must not inject raw XML <laugh> literals');
  assert.ok(parts[2].text.startsWith('... '), 'Dramatic pause should prepend natural ellipsis pause');
  assert.ok(parts[2].styleInstruction.toLowerCase().includes('whisper'));
});

test('buildOfflineProsodySegments modulates rate, pitch, volume, and pauses for offline voices', () => {
  const segs = buildOfflineProsodySegments({
    text: '[whisper] Secret tip here. [dramatic pause] [excited] Now it runs cleanly!',
    styleId: 'conversational',
    speed: 1.0,
    pitchSemitones: 0,
  });

  assert.equal(segs.length, 2);
  assert.ok(segs[0].volume < 0.7, 'Whisper should reduce offline volume');
  assert.ok(segs[1].pauseBeforeMs >= 600, 'Dramatic pause should add silence before next segment');
  assert.ok(segs[1].rate > segs[0].rate, 'Excited segment should speak faster than whisper');
  assert.ok(segs[1].pitch > segs[0].pitch, 'Excited segment should have higher pitch than whisper');
});

test('autoTagScriptOffline inserts balanced EN and ZH tags without dropping original words', () => {
  const enRaw =
    'Stories carried us through centuries. Why does human cadence still move us? Because every pause creates room to feel.';
  const enTagged = autoTagScriptOffline({
    text: enRaw,
    language: 'en',
    styleId: 'documentary',
    intensity: 'natural',
  });
  assert.ok(countExpressionTags(enTagged) >= 2);
  assert.equal(stripExpressionTags(enTagged), enRaw);

  const zhRaw = '会议探讨了科技与人文的结合。为什么关怀如此重要？因为温暖才是根本。';
  const zhTagged = autoTagScriptOffline({
    text: zhRaw,
    language: 'zh',
    styleId: 'documentary',
    intensity: 'natural',
  });
  assert.ok(countExpressionTags(zhTagged) >= 2);
  assert.equal(stripExpressionTags(zhTagged), zhRaw);

  const richZhRaw =
    '将 AI 教育与慈济人文关怀相结合。仅仅追逐利益会让科技变得充满风险。为什么温和与耐心如此重要？因为未来的契机正诞生在温柔的选择里。';
  const richZhTagged = autoTagScriptOffline({
    text: richZhRaw,
    language: 'zh',
    styleId: 'documentary',
    intensity: 'expressive',
  });
  const richTagIds = tokenizeScriptWithTags(richZhTagged)
    .filter((t) => t.type === 'tag')
    .map((t) => t.tagId);
  assert.ok(richTagIds.length >= 3);
  assert.equal(new Set(richTagIds).size, richTagIds.length, 'Tags should have variety without duplicates');
  assert.equal(stripExpressionTags(richZhTagged), richZhRaw);
});
