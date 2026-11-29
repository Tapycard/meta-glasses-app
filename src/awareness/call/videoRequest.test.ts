import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PROMPTS, PROMPT_EVERY_MS, VIDEO_IDLE, videoAnswered, videoFailed, videoHold, videoStarted, videoTick, wantsHold } from './videoRequest.ts';

test('answered: sound first, prompt, family told "waiting"', () => {
  const r = videoAnswered(0, true);
  assert.equal(r.state.phase, 'waiting');
  assert.deepEqual(r.effects, { say: 'prompt', signal: 'waiting' });
  assert.equal(r.effects.startCamera, undefined); // the camera never starts by itself
});

test('glasses not connected: talk only, family told', () => {
  const r = videoAnswered(0, false);
  assert.equal(r.state.phase, 'unavailable');
  assert.deepEqual(r.effects, { say: 'unavailable', signal: 'unavailable' });
  assert.equal(wantsHold(r.state), false);
});

test('no hold: the prompt repeats, then gives up and tells the family', () => {
  let s = videoAnswered(0, true).state;
  const said: string[] = [];
  const signals: string[] = [];
  for (let t = 1000; t <= PROMPT_EVERY_MS * (MAX_PROMPTS + 2); t += 1000) {
    const r = videoTick(s, t);
    s = r.state;
    if (r.effects.say) said.push(r.effects.say);
    if (r.effects.signal) signals.push(r.effects.signal);
  }
  assert.deepEqual(said, [...Array(MAX_PROMPTS - 1).fill('promptAgain'), 'gaveUp']);
  assert.deepEqual(signals, ['gaveUp']);
  assert.equal(s.phase, 'gaveUp');
  assert.equal(wantsHold(s), true); // a hold later still starts the video
});

test('hold starts the camera with a beep; started → on', () => {
  const waiting = videoAnswered(0, true).state;
  const h = videoHold(waiting);
  assert.equal(h.state.phase, 'starting');
  assert.deepEqual(h.effects, { beep: true, say: 'starting', signal: 'starting', startCamera: true });
  const on = videoStarted(h.state);
  assert.equal(on.state.phase, 'on');
  assert.deepEqual(on.effects, { say: 'videoOn', signal: 'on' });
});

test('holds while starting or on do nothing (no double start)', () => {
  const starting = videoHold(videoAnswered(0, true).state).state;
  assert.deepEqual(videoHold(starting).effects, {});
  const on = videoStarted(starting).state;
  assert.deepEqual(videoHold(on).effects, {});
  assert.equal(wantsHold(on), false);
});

test('camera refused: denied, family told; a new hold tries again', () => {
  const starting = videoHold(videoAnswered(0, true).state).state;
  const d = videoFailed(starting);
  assert.equal(d.state.phase, 'denied');
  assert.deepEqual(d.effects, { say: 'denied', signal: 'denied' });
  assert.equal(videoHold(d.state).state.phase, 'starting');
});

test('idle ignores everything', () => {
  assert.deepEqual(videoTick(VIDEO_IDLE, 99_999).effects, {});
  assert.deepEqual(videoHold(VIDEO_IDLE).effects, {});
});
