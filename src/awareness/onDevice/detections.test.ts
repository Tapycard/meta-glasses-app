import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectionsToAnalysis, MIN_SCORE, parseDetections, rotationFor, type Detection } from './detections.ts';

const LABELS = ['person', 'bicycle', 'car', '???', 'chair'];

test('parseDetections reads boxes, classes, scores and count in any order', () => {
  const boxes = new Float32Array([0.1, 0.2, 0.9, 0.6, 0, 0, 0.1, 0.1, 0, 0, 1, 1]);
  const classes = new Float32Array([4, 0, 3]);
  const scores = new Float32Array([0.82, 0.3, 0.9]);
  const count = new Float32Array([3]);
  for (const outputs of [
    [boxes, classes, scores, count],
    [count, scores, classes, boxes],
  ]) {
    const result = parseDetections(outputs, LABELS, MIN_SCORE);
    // person (0.3) is below MIN_SCORE; class 3 is '???'
    assert.equal(result.length, 1);
    assert.equal(result[0].label, 'chair');
    assert.ok(Math.abs(result[0].score - 0.82) < 1e-6);
    assert.deepEqual(
      Object.values(result[0].box).map((v) => Math.round(v * 10) / 10),
      [0.1, 0.2, 0.9, 0.6],
    );
  }
});

test('parseDetections respects count and bad input', () => {
  const r = parseDetections([new Float32Array(8), new Float32Array([4, 4]), new Float32Array([0.9, 0.9]), new Float32Array([1])], LABELS, MIN_SCORE);
  assert.equal(r.length, 1);
  assert.deepEqual(parseDetections([new Float32Array([1])], LABELS, MIN_SCORE), []);
});

test('rotationFor makes frames upright', () => {
  assert.equal(rotationFor('portrait'), '0deg');
  assert.equal(rotationFor('landscape-left'), '90deg');
  assert.equal(rotationFor('landscape-right'), '270deg');
  assert.equal(rotationFor('portrait-upside-down'), '180deg');
});

const det = (label: string, score: number, top: number, left: number, bottom: number, right: number): Detection => ({
  label,
  score,
  box: { top, left, bottom, right },
});

test('a big object in the middle is an obstacle ahead, a small one is not', () => {
  const big = detectionsToAnalysis([det('chair', 0.78, 0.3, 0.35, 0.9, 0.65)], [], 1000).analysis;
  assert.deepEqual(big.events, [{ type: 'obstacle_ahead', direction: 'ahead', distance: 'near', confidence: 0.78 }]);
  assert.deepEqual(detectionsToAnalysis([det('chair', 0.9, 0.5, 0.4, 0.7, 0.6)], [], 1000).analysis.events, []);
  // on the side: only when it fills the view
  assert.deepEqual(detectionsToAnalysis([det('car', 0.9, 0.3, 0.0, 0.8, 0.3)], [], 1000).analysis.events, []);
  assert.equal(detectionsToAnalysis([det('car', 0.9, 0.1, 0.0, 0.9, 0.3)], [], 1000).analysis.events[0].type, 'obstacle_ahead');
  // people are never obstacles
  assert.deepEqual(detectionsToAnalysis([det('person', 0.9, 0.1, 0.3, 0.95, 0.7)], [], 1000).analysis.events, []);
});

test('a person growing over about a second is approaching, on their side', () => {
  let history = detectionsToAnalysis([det('person', 0.8, 0.4, 0.05, 0.7, 0.25)], [], 0).history;
  // 300 ms later: too soon to compare
  const soon = detectionsToAnalysis([det('person', 0.8, 0.3, 0.0, 0.8, 0.3)], history, 300);
  assert.deepEqual(soon.analysis.events, []);
  history = soon.history;
  const later = detectionsToAnalysis([det('person', 0.8, 0.2, 0.0, 0.85, 0.3)], history, 1000);
  assert.deepEqual(later.analysis.events, [
    { type: 'person_approaching', direction: 'left', distance: 'near', confidence: 0.8 },
  ]);
  // old entries are dropped
  const far = detectionsToAnalysis([], later.history, 10_000);
  assert.equal(far.history.length, 1);
});
