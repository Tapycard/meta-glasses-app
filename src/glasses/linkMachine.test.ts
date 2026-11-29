import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKOFF_MS,
  EMPTY_SNAPSHOT,
  MAX_BACKOFF_MS,
  NO_RETRY,
  OPEN_TIMEOUT_MS,
  backoffDelay,
  linkView,
  nextStep,
  refreshRetry,
  type LinkSnapshot,
  type RetryState,
} from './linkMachine.ts';

const snap = (o: Partial<LinkSnapshot> = {}): LinkSnapshot => ({
  ...EMPTY_SNAPSHOT,
  initialized: true,
  registered: true,
  device: 'CONNECTED',
  ...o,
});

test('backoff: first open is immediate, then 1 s, 2 s, 4 s … capped at 30 s', () => {
  assert.equal(backoffDelay(1), 0);
  assert.equal(backoffDelay(2), 1000);
  assert.equal(backoffDelay(3), 2000);
  assert.equal(backoffDelay(4), 4000);
  assert.equal(backoffDelay(50), MAX_BACKOFF_MS);
  assert.equal(backoffDelay(2, 'CAPABILITY_DENIED'), MAX_BACKOFF_MS);
});

test('wanted + stopped: opens at once, then backs off after each failure', () => {
  let retry: RetryState = NO_RETRY;
  let now = 0;
  let step = nextStep(snap(), retry, now, true);
  assert.equal(step.action, 'open');
  retry = step.retry;
  assert.deepEqual(retry, { attempt: 1, nextAt: null });

  // The open failed: wait 1 s.
  step = nextStep(snap({ errorCode: 'DEVICE_DISCONNECTED' }), retry, now, true);
  assert.equal(step.action, 'wait');
  assert.equal(step.retry.nextAt, BACKOFF_MS[0]);
  retry = step.retry;

  now = 500;
  assert.equal(nextStep(snap(), retry, now, true).action, 'wait');
  now = 1000;
  step = nextStep(snap(), retry, now, true);
  assert.equal(step.action, 'open');
  assert.deepEqual(step.retry, { attempt: 2, nextAt: null });

  // Fails again: 2 s.
  step = nextStep(snap(), step.retry, now, true);
  assert.equal(step.retry.nextAt, now + BACKOFF_MS[1]);
});

test('started resets the backoff; opening waits', () => {
  const busy: RetryState = { attempt: 4, nextAt: null };
  assert.deepEqual(nextStep(snap({ session: 'STARTED' }), busy, 0, true), { action: 'none', retry: NO_RETRY });
  assert.deepEqual(nextStep(snap({ session: 'PAUSED' }), busy, 0, true), { action: 'none', retry: NO_RETRY });
  assert.equal(nextStep(snap({ session: 'STARTING' }), busy, 0, true, 0).action, 'wait');
});

test('an open stuck in STARTING is closed after the timeout', () => {
  assert.equal(nextStep(snap({ session: 'STARTING' }), NO_RETRY, OPEN_TIMEOUT_MS + 1, true, 0).action, 'close');
});

test('not wanted / not registered: close an open session, never open', () => {
  assert.equal(nextStep(snap({ session: 'STARTED' }), NO_RETRY, 0, false).action, 'close');
  assert.equal(nextStep(snap(), NO_RETRY, 0, false).action, 'none');
  assert.equal(nextStep(snap({ registered: false }), NO_RETRY, 0, true).action, 'none');
  assert.equal(nextStep(snap({ initialized: false }), NO_RETRY, 0, true).action, 'none');
});

test('errors the user must fix retry at the slowest rate', () => {
  const step = nextStep(snap({ errorCode: 'CAPABILITY_DENIED' }), { attempt: 1, nextAt: null }, 100, true);
  assert.equal(step.action, 'wait');
  assert.equal(step.retry.nextAt, 100 + MAX_BACKOFF_MS);
});

test('refresh clears the backoff so the next step opens right away', () => {
  const step = nextStep(snap(), refreshRetry(), 0, true);
  assert.equal(step.action, 'open');
});

test('view: connected, paused, connecting, disconnected, error', () => {
  assert.equal(linkView(snap({ session: 'STARTED' })).status, 'connected');
  assert.deepEqual(linkView(snap({ session: 'PAUSED' })), { status: 'connected', paused: true, reason: null });
  assert.equal(linkView(snap({ session: 'STARTING' })).status, 'connecting');
  // Dropped but retrying while the Bluetooth link is up.
  assert.equal(linkView(snap({ errorCode: 'DEVICE_DISCONNECTED' }), { attempt: 1, nextAt: 1000 }).status, 'connecting');
  // Glasses off / out of range.
  assert.equal(linkView(snap({ device: 'DISCONNECTED' }), { attempt: 1, nextAt: 1000 }).status, 'disconnected');
  assert.equal(linkView(snap({ registered: false })).status, 'disconnected');
  assert.deepEqual(linkView(snap({ errorCode: 'DWA_UNAVAILABLE' })), { status: 'error', paused: false, reason: 'DWA_UNAVAILABLE' });
  assert.equal(linkView(snap({ errorCode: 'NO_ELIGIBLE_DEVICE' }), { attempt: 3, nextAt: null }).status, 'error');
  assert.equal(linkView({ ...EMPTY_SNAPSHOT }).status, 'error');
});
