import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOfflineProsodySegments,
  buildTaggedSpeechParts,
  countExpressionTags,
  hasExpressionTags,
  stripExpressionTags,
  tokenizeScriptWithTags,
} from './expressionTags';

test('tokenizeScriptWithTags and stripExpressionTags handle ElevenLabs-style tags cleanly', () => {
  const script =
    '[thoughtful] Why did the loop freeze? [chuckles] Because of while True! [short pause] [whisper] Press Control C.';
  assert.equal(hasExpressionTags(script), true);
  assert.equal(countExpressionTags(script), 4);

  const tokens = tokenizeScriptWithTags(script);
  const tagTokens = tokens.filter((t) => t.type === 'tag');
  assert.deepEqual(
    tagTokens.map((t) => t.tagId),
    ['thoughtful', 'chuckles', 'short pause', 'whisper']
  );

  const stripped = stripExpressionTags(script);
  assert.equal(
    stripped,
    'Why did the loop freeze? Because of while True! Press Control C.'
  );
  assert.equal(hasExpressionTags(stripped), false);
});

test('buildTaggedSpeechParts maps emotions to per-part style instructions and vocal bursts', () => {
  const parts = buildTaggedSpeechParts({
    text: '[thoughtful] Let us check the loop. [chuckles] That froze fast! [whisper] Press Control C.',
    language: 'en',
    baseStyleInstruction: 'Warm conversational host',
  });

  assert.equal(parts.length, 3);
  assert.ok(parts[0].styleInstruction.includes('thoughtful'));
  assert.ok(parts[1].text.startsWith('<laugh>'));
  assert.ok(parts[2].styleInstruction.includes('whisper'));
  assert.equal(parts[2].text, 'Press Control C.');
});

test('buildOfflineProsodySegments modulates rate, pitch, volume, and pauses for offline female voice', () => {
  const segs = buildOfflineProsodySegments({
    text: '[whisper] Secret tip here. [short pause] [excited] Now it runs cleanly!',
    styleId: 'conversational',
    speed: 1.0,
    pitchSemitones: 0,
  });

  assert.equal(segs.length, 2);
  assert.ok(segs[0].volume < 0.7, 'Whisper should reduce offline volume');
  assert.ok(segs[1].pauseBeforeMs >= 400, 'Short pause should add silence before next segment');
  assert.ok(segs[1].rate > segs[0].rate, 'Excited segment should speak faster than whisper');
  assert.ok(segs[1].pitch > segs[0].pitch, 'Excited segment should have higher pitch than whisper');
});
