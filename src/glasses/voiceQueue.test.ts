import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_QUEUE, MAX_WAITING, busyAtOrAbove, clearSource, enqueue, finished, type QueueState, type VoiceItem, type VoicePriority, type VoiceSource } from './voiceQueue.ts';

let nextId = 1;
const item = (priority: VoicePriority, o: Partial<VoiceItem> & { source?: VoiceSource } = {}): VoiceItem => ({
  id: nextId++,
  priority,
  source: o.source ?? 'glasses',
  lines: [{ text: o.dedupeKey ?? priority, lang: 'en' }],
  ...o,
});

test('idle: plays at once', () => {
  const a = item('info');
  const r = enqueue(EMPTY_QUEUE, a);
  assert.deepEqual(r.effect, { kind: 'play', item: a });
  assert.equal(r.state.current, a);
});

test('higher priority interrupts; an interrupted system line resumes after', () => {
  const sys = item('system');
  let s: QueueState = enqueue(EMPTY_QUEUE, sys).state;
  const call = item('call', { source: 'call' });
  const r = enqueue(s, call);
  assert.equal(r.effect.kind, 'interrupt');
  assert.equal(r.state.current, call);
  assert.deepEqual(r.state.waiting, [sys]);
  s = finished(r.state, 0, call.id).state;
  assert.equal(s.current, sys);
});

test('an interrupted info line is dropped, not resumed', () => {
  const info = item('info', { source: 'awareness' });
  const s = enqueue(EMPTY_QUEUE, info).state;
  const r = enqueue(s, item('safety'));
  assert.deepEqual(r.dropped, [info]);
  assert.equal(r.state.waiting.length, 0);
});

test('info never queues behind something playing', () => {
  const s = enqueue(EMPTY_QUEUE, item('system')).state;
  const info = item('info');
  const r = enqueue(s, info);
  assert.equal(r.effect.kind, 'none');
  assert.deepEqual(r.dropped, [info]);
});

test('lower or equal priority waits, in priority order then first come first served', () => {
  let s = enqueue(EMPTY_QUEUE, item('call', { source: 'call' })).state;
  const sys1 = item('system');
  const safety = item('safety');
  const sys2 = item('system');
  s = enqueue(s, sys1).state;
  s = enqueue(s, safety).state;
  s = enqueue(s, sys2).state;
  assert.deepEqual(s.waiting, [safety, sys1, sys2]);
});

test('duplicates (same dedupeKey) are dropped while playing or waiting', () => {
  const a = item('safety', { dedupeKey: 'stop-obstacle' });
  let s = enqueue(EMPTY_QUEUE, a).state;
  const r = enqueue(s, item('safety', { dedupeKey: 'stop-obstacle' }));
  assert.equal(r.dropped.length, 1);
  s = enqueue(s, item('system', { dedupeKey: 'glasses-off' })).state;
  assert.equal(enqueue(s, item('system', { dedupeKey: 'glasses-off' })).dropped.length, 1);
});

test('expired waiting lines are skipped', () => {
  let s = enqueue(EMPTY_QUEUE, item('call', { source: 'call' })).state;
  const old = item('system', { expiresAt: 100 });
  const fresh = item('system');
  s = enqueue(s, old).state;
  s = enqueue(s, fresh).state;
  const r = finished(s, 200);
  assert.equal(r.state.current, fresh);
  assert.deepEqual(r.dropped, [old]);
});

test('a stale "finished" callback for an earlier item is ignored', () => {
  const a = item('system');
  const s = enqueue(EMPTY_QUEUE, a).state;
  assert.equal(finished(s, 0, a.id + 999).state, s);
});

test('clearSource stops that source only and moves on', () => {
  let s = enqueue(EMPTY_QUEUE, item('info', { source: 'awareness' })).state;
  const r1 = clearSource(s, 'awareness', 0);
  assert.equal(r1.effect.kind, 'stop');
  assert.equal(r1.state.current, null);

  const call = item('call', { source: 'call' });
  s = enqueue(EMPTY_QUEUE, call).state;
  const alert = item('safety', { source: 'alerts' });
  s = enqueue(s, alert).state;
  const r2 = clearSource(s, 'call', 0);
  assert.deepEqual(r2.effect, { kind: 'interrupt', item: alert });
  // Clearing another source leaves the current line alone.
  assert.equal(clearSource(r2.state, 'awareness', 0).effect.kind, 'none');
});

test('the waiting list is capped; the lowest priority goes first', () => {
  let s = enqueue(EMPTY_QUEUE, item('call', { source: 'call' })).state;
  for (let i = 0; i < MAX_WAITING; i++) s = enqueue(s, item('system')).state;
  const r = enqueue(s, item('safety'));
  assert.equal(r.state.waiting.length, MAX_WAITING);
  assert.equal(r.state.waiting[0].priority, 'safety');
  assert.equal(r.dropped[0].priority, 'system');
});

test('busyAtOrAbove', () => {
  const s = enqueue(EMPTY_QUEUE, item('system')).state;
  assert.equal(busyAtOrAbove(s, 'info'), true);
  assert.equal(busyAtOrAbove(s, 'safety'), false);
  assert.equal(busyAtOrAbove(EMPTY_QUEUE, 'info'), false);
});

test('immediate safety warnings interrupt even a call prompt, which resumes after', () => {
  const call = item('call', { source: 'call' });
  const s = enqueue(EMPTY_QUEUE, call).state;
  const stop = item('immediate', { source: 'awareness' });
  const r = enqueue(s, stop);
  assert.equal(r.effect.kind, 'interrupt');
  assert.deepEqual(r.state.waiting, [call]);
});
