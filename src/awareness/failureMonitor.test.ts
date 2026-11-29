import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialFailureState, onHealth, onOutcome } from './failureMonitor.ts';

test('network failure is spoken once and pauses; health brings it back', () => {
  let s = initialFailureState();
  let r = onOutcome(s, { ok: false, kind: 'network', roundTripMs: 100 });
  assert.deepEqual(r.output, { say: 'noConnection', pause: true });
  s = r.state;
  r = onOutcome(s, { ok: false, kind: 'network', roundTripMs: 100 });
  assert.deepEqual(r.output, { pause: true });
  r = onHealth(r.state, false);
  assert.deepEqual(r.output, { pause: true });
  r = onHealth(r.state, true);
  assert.deepEqual(r.output, { say: 'backOnline' });
  assert.equal(r.state.offline, false);
});

test('"delayed" only after 2 slow/failed results in a row, then ticks', () => {
  let r = onOutcome(initialFailureState(), { ok: true, roundTripMs: 5200 }, 0);
  assert.deepEqual(r.output, { tick: true }); // one slow answer: earcon only
  r = onOutcome(r.state, { ok: false, kind: 'timeout', roundTripMs: 8000 }, 2000);
  assert.deepEqual(r.output, { say: 'delayed' });
  r = onOutcome(r.state, { ok: false, kind: 'timeout', roundTripMs: 8000 }, 4000);
  assert.deepEqual(r.output, { tick: true });
  r = onOutcome(r.state, { ok: true, roundTripMs: 1500 }, 6000);
  assert.deepEqual(r.output, {});
});

test('"delayed" is said at most once a minute on a patchy connection', () => {
  let r = onOutcome(initialFailureState(), { ok: false, kind: 'server', roundTripMs: 300 }, 0);
  r = onOutcome(r.state, { ok: false, kind: 'server', roundTripMs: 300 }, 1000);
  assert.deepEqual(r.output, { say: 'delayed' });
  r = onOutcome(r.state, { ok: true, roundTripMs: 1500 }, 3000); // recovers
  r = onOutcome(r.state, { ok: false, kind: 'server', roundTripMs: 300 }, 5000);
  r = onOutcome(r.state, { ok: false, kind: 'server', roundTripMs: 300 }, 7000);
  assert.deepEqual(r.output, { tick: true }); // within a minute: earcon only
  r = onOutcome(r.state, { ok: true, roundTripMs: 1500 }, 9000);
  r = onOutcome(r.state, { ok: false, kind: 'server', roundTripMs: 300 }, 62_000);
  r = onOutcome(r.state, { ok: false, kind: 'server', roundTripMs: 300 }, 63_000);
  assert.deepEqual(r.output, { say: 'delayed' });
});

test('our own busy skips are silent', () => {
  const r = onOutcome(initialFailureState(), { ok: false, kind: 'busy', roundTripMs: 5 });
  assert.deepEqual(r.output, {});
});
