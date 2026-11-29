import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COOLDOWN_MS,
  INITIAL_SAFETY,
  estimateDistanceM,
  positionOf,
  stepSafety,
  toObjects,
  warningText,
  type SafetyState,
} from './safety.ts';
import type { Detection } from './onDevice/detections.ts';

// A box `h` tall (fraction of the frame), centred at x.
const det = (label: string, h: number, x = 0.5, score = 0.8, bottom = 0.8): Detection => ({
  label,
  score,
  box: { top: bottom - h, bottom, left: x - 0.15, right: x + 0.15 },
});

function run(frames: Detection[][], start: SafetyState = INITIAL_SAFETY, t0 = 0, every = 300) {
  let s = start;
  const said: string[] = [];
  frames.forEach((f, i) => {
    const r = stepSafety(s, f, t0 + i * every);
    s = r.state;
    if (r.warning) said.push(r.warning.en);
  });
  return { said, state: s };
}

test('distance grows as the box shrinks; a box cut off at the bottom is close', () => {
  const near = estimateDistanceM('chair', { top: 0.2, bottom: 0.8, left: 0.4, right: 0.6 })!;
  const far = estimateDistanceM('chair', { top: 0.5, bottom: 0.7, left: 0.4, right: 0.6 })!;
  assert.ok(near < far, `${near} < ${far}`);
  assert.ok(estimateDistanceM('dining table', { top: 0.8, bottom: 1, left: 0.2, right: 0.8 })! <= 1);
  assert.equal(estimateDistanceM('cup', { top: 0.2, bottom: 0.8, left: 0.4, right: 0.6 }), null); // not an obstacle
});

test('positions from the box centre', () => {
  assert.deepEqual([0.1, 0.3, 0.5, 0.7, 0.9].map(positionOf), ['left', 'slightly_left', 'ahead', 'slightly_right', 'right']);
});

test('only objects in the walking path count', () => {
  const [inPath] = toObjects([det('chair', 0.5, 0.5)]);
  const [aside] = toObjects([det('chair', 0.5, 0.05)]);
  assert.equal(inPath.inPath, true);
  assert.equal(aside.inPath, false);
});

test('far objects are not warnings; approaching needs 2 frames; named first, with metres', () => {
  const far = det('dining table', 0.12); // ~4 m
  assert.deepEqual(run([[far], [far], [far]]).said, []);
  const mid = det('dining table', 0.35); // ~1.4–2.5 m
  const r = run([[mid], [mid]]);
  assert.equal(r.said.length, 1);
  assert.match(r.said[0], /^Table ahead, about \d(\.5)? metres?\. Bear (left|right)\.$/);
});

test('immediate fires on the first frame, names the object and says where to step', () => {
  const close = det('chair', 0.9, 0.5, 0.8, 0.98);
  const { said } = run([[close]]);
  assert.deepEqual(said, ['Stop. Chair directly ahead. Step left.']);
});

test('no spam: same tier and side are not repeated until the cooldown', () => {
  const mid = det('chair', 0.4);
  const frames = Array.from({ length: 10 }, () => [mid]); // 3 s of frames
  assert.equal(run(frames).said.length, 1);
  const long = Array.from({ length: Math.ceil(COOLDOWN_MS / 300) + 4 }, () => [mid]);
  assert.equal(run(long).said.length, 2); // once more after the cooldown
});

test('getting closer escalates at once: approaching → immediate', () => {
  const mid = det('dining table', 0.35);
  const close = det('dining table', 0.9, 0.5, 0.8, 0.99);
  const { said } = run([[mid], [mid], [close]]);
  assert.equal(said.length, 2);
  assert.match(said[0], /^Table ahead, about/);
  assert.equal(said[1], 'Stop. Table directly ahead. Step left.');
});

test('a one-frame detector miss does not cause a repeat', () => {
  const mid = det('chair', 0.4);
  assert.equal(run([[mid], [mid], [], [mid], [mid]]).said.length, 1);
});

test('unknown objects never become warnings; Arabic text exists', () => {
  assert.deepEqual(run([[det('cup', 0.9, 0.5, 0.9, 0.99)]]).said, []);
  const t = warningText('immediate', { label: 'chair', score: 0.9, position: 'ahead', distanceM: 0.8, inPath: true });
  assert.match(t.ar, /^قف\. كرسي/);
});
