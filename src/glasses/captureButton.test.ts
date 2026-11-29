import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AFTER_HOLD_MS, DEBOUNCE_MS, FRESH_BUTTON, pressAction, type CaptureContext, type PressType } from './captureButton.ts';

const act = (type: PressType, context: CaptureContext, at = 10_000) => pressAction(FRESH_BUTTON, { type, at }, context).action;

test('idle: short press describes the surroundings; hold and double do nothing', () => {
  assert.equal(act('short', 'idle'), 'describe');
  assert.equal(act('hold', 'idle'), 'none');
  assert.equal(act('double', 'idle'), 'none');
});

test('family call waiting for video: hold starts it, short repeats the prompt (never describes)', () => {
  assert.equal(act('hold', 'callWaitingVideo'), 'startVideo');
  assert.equal(act('short', 'callWaitingVideo'), 'repeatPrompt');
});

test('in a call with sound only: hold starts the video, short does nothing', () => {
  assert.equal(act('hold', 'inCall'), 'startVideo');
  assert.equal(act('short', 'inCall'), 'none');
});

test('in a video call: nothing (no accidental stop)', () => {
  assert.equal(act('hold', 'inVideoCall'), 'none');
  assert.equal(act('short', 'inVideoCall'), 'none');
});

test('duplicates within the debounce time are ignored', () => {
  const first = pressAction(FRESH_BUTTON, { type: 'short', at: 0 }, 'idle');
  assert.equal(first.action, 'describe');
  const dup = pressAction(first.mem, { type: 'short', at: DEBOUNCE_MS - 1 }, 'idle');
  assert.deepEqual([dup.action, dup.ignored], ['none', 'duplicate']);
  // A burst keeps extending the window.
  const dup2 = pressAction(dup.mem, { type: 'short', at: DEBOUNCE_MS * 1.5 }, 'idle');
  assert.equal(dup2.ignored, 'duplicate');
  const later = pressAction(dup2.mem, { type: 'short', at: DEBOUNCE_MS * 3 }, 'idle');
  assert.equal(later.action, 'describe');
});

test('a short press right after a hold is the release, not a new press', () => {
  const hold = pressAction(FRESH_BUTTON, { type: 'hold', at: 0 }, 'callWaitingVideo');
  assert.equal(hold.action, 'startVideo');
  const release = pressAction(hold.mem, { type: 'short', at: AFTER_HOLD_MS - 1 }, 'inVideoCall');
  assert.deepEqual([release.action, release.ignored], ['none', 'release']);
  assert.equal(pressAction(hold.mem, { type: 'short', at: AFTER_HOLD_MS + 1 }, 'idle').action, 'describe');
});

test('a different press type is not a duplicate', () => {
  const s = pressAction(FRESH_BUTTON, { type: 'short', at: 0 }, 'callWaitingVideo');
  assert.equal(pressAction(s.mem, { type: 'hold', at: 100 }, 'callWaitingVideo').action, 'startVideo');
});
