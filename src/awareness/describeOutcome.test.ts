import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeLines } from './describeOutcome.ts';

test('a scene is spoken in the chosen language', () => {
  const o = { kind: 'scene' as const, en: 'Door ahead, chair on the left.', ar: 'باب قدامك، كرسي على اليسار.' };
  assert.deepEqual(describeLines(o, 'en'), [{ key: 'scene', text: o.en, lang: 'en' }]);
  assert.deepEqual(describeLines(o, 'ar'), [{ key: 'scene', text: o.ar, lang: 'ar' }]);
  assert.deepEqual(describeLines(o, 'both').map((l) => (l.key === 'scene' ? l.lang : l.key)), ['en', 'ar']);
});

test('Arabic asked, only English available: English rather than silence', () => {
  assert.deepEqual(describeLines({ kind: 'scene', en: 'Stairs ahead.', ar: null }, 'ar'), [{ key: 'scene', text: 'Stairs ahead.', lang: 'en' }]);
});

test('empty answer is a failure, never silence', () => {
  assert.deepEqual(describeLines({ kind: 'scene', en: null, ar: null }, 'en'), [{ key: 'failed' }]);
});

test('every failure has its own spoken line', () => {
  for (const kind of ['busy', 'noGlasses', 'noCamera', 'offline', 'failed'] as const) {
    assert.deepEqual(describeLines({ kind }, 'en'), [{ key: kind }]);
  }
});
