import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAnalysis, limitWords } from './parseAnalysis.ts';

test('accepts a well-formed response', () => {
  const result = parseAnalysis({
    events: [{ type: 'stairs', direction: 'ahead', distance: 'near', confidence: 0.82 }],
    scene: 'Stairs going down ahead.',
  });
  assert.deepEqual(result, {
    events: [{ type: 'stairs', direction: 'ahead', distance: 'near', confidence: 0.82 }],
    scene: 'Stairs going down ahead.',
  });
});

test('drops "none" events and keeps the scene', () => {
  const result = parseAnalysis({
    events: [{ type: 'none', direction: 'ahead', distance: 'far', confidence: 0.9 }],
    scene: 'An empty corridor.',
  });
  assert.deepEqual(result, { events: [], scene: 'An empty corridor.' });
});

test('clamps confidence and defaults bad direction/distance', () => {
  const result = parseAnalysis({
    events: [{ type: 'waving', direction: 'behind', distance: 'close', confidence: 1.7 }],
    scene: 'x',
  });
  assert.deepEqual(result?.events, [{ type: 'waving', direction: 'ahead', distance: 'far', confidence: 1 }]);
});

test('drops events with unknown type or missing confidence', () => {
  const result = parseAnalysis({
    events: [
      { type: 'dog', direction: 'left', distance: 'near', confidence: 0.9 },
      { type: 'stairs', direction: 'left', distance: 'near' },
      { type: 'stairs', direction: 'left', distance: 'near', confidence: Number.NaN },
    ],
    scene: 'x',
  });
  assert.deepEqual(result?.events, []);
});

test('rejects malformed responses', () => {
  assert.equal(parseAnalysis(null), null);
  assert.equal(parseAnalysis('{"events":[]}'), null);
  assert.equal(parseAnalysis({ events: 'none', scene: 'x' }), null);
  assert.equal(parseAnalysis({ events: [] }), null);
});

test('limits the scene to 12 words', () => {
  const long = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen';
  assert.equal(parseAnalysis({ events: [], scene: long })?.scene, 'one two three four five six seven eight nine ten eleven twelve.');
  assert.equal(limitWords('  a   b  ', 12), 'a b');
});
