import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FRESH_CALL,
  MAX_REJOINS,
  REJOIN_DELAYS_MS,
  REMOTE_GRACE_MS,
  STUCK_RECONNECT_MS,
  callStatus,
  stepCall,
  type CallInput,
  type CallMemory,
} from './callMachine.ts';

const live: CallInput = { native: 'connected', remoteCount: 1, everConnected: true };

function run(steps: Array<[CallInput, number]>, mem: CallMemory = FRESH_CALL) {
  const decisions: string[] = [];
  for (const [input, at] of steps) {
    const r = stepCall(input, mem, at);
    mem = r.mem;
    if (r.decision.kind !== 'none') decisions.push(r.decision.kind === 'hangup' ? `hangup:${r.decision.reason}` : 'rejoin');
  }
  return { decisions, mem };
}

test('a short drop of the other side does not end the call', () => {
  const gone: CallInput = { ...live, remoteCount: 0 };
  const { decisions } = run([[live, 0], [gone, 1000], [gone, 1000 + REMOTE_GRACE_MS - 1], [live, 1000 + REMOTE_GRACE_MS]]);
  assert.deepEqual(decisions, []);
  assert.equal(callStatus(gone, FRESH_CALL), 'reconnecting');
});

test('the other side gone for good ends the call after the grace time', () => {
  const gone: CallInput = { ...live, remoteCount: 0 };
  const { decisions } = run([[live, 0], [gone, 1000], [gone, 1000 + REMOTE_GRACE_MS]]);
  assert.deepEqual(decisions, ['hangup:familyLeft']);
});

test('before the call is answered, nobody there is just "connecting"', () => {
  const ringing: CallInput = { native: 'waiting', remoteCount: 0, everConnected: false };
  assert.deepEqual(run([[ringing, 0], [ringing, REMOTE_GRACE_MS * 5]]).decisions, []);
  assert.equal(callStatus(ringing, FRESH_CALL), 'connecting');
});

test('failed: rejoins with backoff, then gives up', () => {
  const failed: CallInput = { ...live, native: 'failed' };
  let t = 0;
  const steps: Array<[CallInput, number]> = [[failed, t]];
  t += REJOIN_DELAYS_MS[0];
  steps.push([failed, t]); // first rejoin due
  steps.push([failed, t + 1]); // still failed: schedule second
  t += 1 + REJOIN_DELAYS_MS[1];
  steps.push([failed, t]); // second rejoin
  steps.push([failed, t + 1]); // out of rejoins
  const { decisions } = run(steps);
  assert.deepEqual(decisions, ['rejoin', 'rejoin', 'hangup:failed']);
  assert.equal(MAX_REJOINS, 2);
});

test('a rejoin that works resets the rejoin budget', () => {
  const failed: CallInput = { ...live, native: 'failed' };
  const r = run([[failed, 0], [failed, REJOIN_DELAYS_MS[0]], [live, REJOIN_DELAYS_MS[0] + 500]]);
  assert.equal(r.mem.rejoins, 0);
});

test('stuck reconnecting is treated like failed', () => {
  const rec: CallInput = { ...live, native: 'reconnecting' };
  const { decisions } = run([[rec, 0], [rec, STUCK_RECONNECT_MS], [rec, STUCK_RECONNECT_MS + REJOIN_DELAYS_MS[0]]]);
  assert.deepEqual(decisions, ['rejoin']);
});

test('status words', () => {
  assert.equal(callStatus(live, FRESH_CALL), 'connected');
  assert.equal(callStatus({ ...live, native: 'reconnecting' }, FRESH_CALL), 'reconnecting');
  assert.equal(callStatus({ ...live, native: 'failed' }, { ...FRESH_CALL, rejoins: MAX_REJOINS }), 'failed');
  assert.equal(callStatus({ ...live, native: 'ended' }, FRESH_CALL), 'ended');
});
