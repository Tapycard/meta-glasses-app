import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toAnalysis } from './azure-vision.mjs';

const meta = { width: 300, height: 600 };
const person = (x, y, w, h, confidence = 0.8) => ({ object: 'person', confidence, rectangle: { x, y, w, h } });

test('caption becomes the scene sentence', () => {
  const { analysis } = toAnalysis({ metadata: meta, description: { captions: [{ text: 'a hallway with a door', confidence: 0.6 }] } }, null);
  assert.equal(analysis.scene, 'A hallway with a door.');
  assert.deepEqual(analysis.events, []);
});

test('large object in the middle third is an obstacle ahead, near', () => {
  const { analysis } = toAnalysis(
    { metadata: meta, objects: [{ object: 'box', confidence: 0.7, rectangle: { x: 110, y: 300, w: 80, h: 300 } }] },
    null,
  );
  assert.deepEqual(analysis.events, [{ type: 'obstacle_ahead', direction: 'ahead', distance: 'near', confidence: 0.7 }]);
});

test('small or side objects are not obstacles', () => {
  const { analysis } = toAnalysis(
    {
      metadata: meta,
      objects: [
        { object: 'chair', confidence: 0.9, rectangle: { x: 120, y: 500, w: 40, h: 80 } },
        { object: 'table', confidence: 0.9, rectangle: { x: 0, y: 200, w: 60, h: 400 } },
      ],
    },
    null,
  );
  assert.deepEqual(analysis.events, []);
});

test('stairs tag above threshold reports stairs ahead', () => {
  const { analysis } = toAnalysis({ metadata: meta, tags: [{ name: 'stairs', confidence: 0.83 }, { name: 'indoor', confidence: 0.99 }] }, null);
  assert.deepEqual(analysis.events, [{ type: 'stairs', direction: 'ahead', distance: 'near', confidence: 0.83 }]);
  assert.deepEqual(toAnalysis({ metadata: meta, tags: [{ name: 'stairs', confidence: 0.4 }] }, null).analysis.events, []);
});

test('waving only when Azure mentions it, with the person direction', () => {
  const response = {
    metadata: meta,
    objects: [person(10, 200, 80, 200)],
    description: { captions: [{ text: 'a man waving his hand', confidence: 0.55 }] },
  };
  const { analysis } = toAnalysis(response, null);
  assert.deepEqual(analysis.events, [{ type: 'waving', direction: 'left', distance: 'far', confidence: 0.55 }]);
  assert.deepEqual(toAnalysis({ metadata: meta, objects: [person(10, 200, 80, 200)] }, null).analysis.events, []);
});

test('person getting bigger between frames is approaching', () => {
  const first = toAnalysis({ metadata: meta, objects: [person(120, 300, 60, 150)] }, null, 1000);
  const second = toAnalysis({ metadata: meta, objects: [person(110, 200, 80, 320)] }, first.persons, 3000);
  assert.deepEqual(second.analysis.events, [{ type: 'person_approaching', direction: 'ahead', distance: 'near', confidence: 0.8 }]);
});

test('approach needs a recent previous frame', () => {
  const first = toAnalysis({ metadata: meta, objects: [person(120, 300, 60, 150)] }, null, 1000);
  const late = toAnalysis({ metadata: meta, objects: [person(110, 200, 80, 320)] }, first.persons, 9000);
  assert.deepEqual(late.analysis.events, []);
});

test('people are never treated as obstacles', () => {
  const { analysis } = toAnalysis({ metadata: meta, objects: [person(100, 100, 100, 500)] }, null);
  assert.deepEqual(analysis.events, []);
});

test('an object filling the view is an obstacle even off-centre', () => {
  const tall = { object: 'door', confidence: 0.66, rectangle: { x: 0, y: 0, w: 90, h: 450 } }; // 75% tall, left
  const wide = { object: 'table', confidence: 0.8, rectangle: { x: 150, y: 400, w: 190, h: 150 } }; // 63% wide
  assert.deepEqual(toAnalysis({ metadata: meta, objects: [tall] }, null).analysis.events, [
    { type: 'obstacle_ahead', direction: 'ahead', distance: 'near', confidence: 0.66 },
  ]);
  assert.deepEqual(toAnalysis({ metadata: meta, objects: [wide] }, null).analysis.events, [
    { type: 'obstacle_ahead', direction: 'ahead', distance: 'near', confidence: 0.8 },
  ]);
});

test('a close-up with no box counts as an obstacle that needs two frames', () => {
  const byCaption = { metadata: meta, description: { captions: [{ text: 'a close up of a door', confidence: 0.4 }] } };
  const byTag = { metadata: meta, tags: [{ name: 'close-up', confidence: 0.7 }] };
  const weakTag = { metadata: meta, tags: [{ name: 'close-up', confidence: 0.5 }] };
  const expected = [{ type: 'obstacle_ahead', direction: 'ahead', distance: 'near', confidence: 0.75 }];
  assert.deepEqual(toAnalysis(byCaption, null).analysis.events, expected);
  assert.deepEqual(toAnalysis(byTag, null).analysis.events, expected);
  assert.deepEqual(toAnalysis(weakTag, null).analysis.events, []);
});

test('stairs in the caption alone counts, at 0.75 (needs 2 frames)', () => {
  const caption = (text) => ({ metadata: meta, description: { captions: [{ text, confidence: 0.42 }] } });
  assert.deepEqual(toAnalysis(caption('a staircase in a building'), null).analysis.events, [
    { type: 'stairs', direction: 'ahead', distance: 'near', confidence: 0.75 },
  ]);
  assert.deepEqual(toAnalysis(caption('a man walking down the steps'), null).analysis.events[0].type, 'stairs');
  assert.deepEqual(toAnalysis(caption('a kitchen with a stove'), null).analysis.events, []);
  // a strong tag keeps its own confidence
  const both = toAnalysis({ ...caption('stairs in a hallway'), tags: [{ name: 'stairs', confidence: 0.91 }] }, null);
  assert.equal(both.analysis.events[0].confidence, 0.91);
});
