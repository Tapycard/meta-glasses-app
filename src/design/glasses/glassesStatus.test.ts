import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announcement, glassesStatusView } from './glassesStatus.ts';
import type { GlassesSummary } from '../../glasses/glassesState';

const summary = (over: Partial<GlassesSummary> = {}): GlassesSummary => ({
  status: 'connected',
  device: null,
  worn: true,
  folded: false,
  batteryPercent: 78,
  charging: false,
  overheating: false,
  needsUpdate: false,
  ...over,
});

test('connected: success, breathing hero, flow done', () => {
  const v = glassesStatusView(summary());
  assert.equal(v.key, 'connected');
  assert.equal(v.tone, 'success');
  assert.equal(v.hero, 'connected');
  assert.equal(v.step, 4);
  assert.equal(v.action, null);
  assert.equal(v.battery, 78);
});

test('connected but low battery or warm: warning tone, still connected', () => {
  assert.equal(glassesStatusView(summary({ batteryPercent: 15 })).tone, 'warning');
  assert.equal(glassesStatusView(summary({ batteryPercent: 15 })).lowBattery, true);
  assert.equal(glassesStatusView(summary({ batteryPercent: 15, charging: true })).lowBattery, false);
  assert.equal(glassesStatusView(summary({ overheating: true })).tone, 'warning');
});

test('test build with the phone camera never says connected', () => {
  const v = glassesStatusView(summary(), { simulated: true });
  assert.equal(v.key, 'simulated');
  assert.equal(v.action, 'connect_real');
});

test('connect flow steps follow the Meta AI hand-off', () => {
  assert.equal(glassesStatusView(summary({ status: 'ready_to_connect' })).step, 0);
  assert.equal(glassesStatusView(summary({ status: 'ready_to_connect' })).action, 'connect');
  assert.equal(glassesStatusView(summary({ status: 'connecting' })).step, 1);
  assert.equal(glassesStatusView(summary({ status: 'connecting' })).hero, 'waiting');
  assert.equal(glassesStatusView(summary({ status: 'registered_no_glasses' })).key, 'not_nearby');
  assert.equal(glassesStatusView(summary({ status: 'registered_no_glasses' })).step, 2);
});

test('failures have a specific cause and one fix', () => {
  assert.deepEqual(
    [glassesStatusView(summary({ status: 'unavailable' })).key, glassesStatusView(summary({ status: 'unavailable' })).action],
    ['no_meta_ai', 'install_meta_ai'],
  );
  const err = glassesStatusView(summary({ status: 'ready_to_connect' }), { registrationError: 'denied' });
  assert.deepEqual([err.key, err.action, err.tone], ['error', 'retry', 'danger']);
  assert.equal(glassesStatusView(summary({ status: 'sdk_error' })).key, 'error');
  const upd = glassesStatusView(summary({ needsUpdate: true }));
  assert.deepEqual([upd.key, upd.action], ['update', 'update']);
});

test('announcements: connected, disconnected, low battery, once', () => {
  const on = glassesStatusView(summary());
  const off = glassesStatusView(summary({ status: 'registered_no_glasses' }));
  const low = glassesStatusView(summary({ batteryPercent: 12 }));
  assert.equal(announcement(null, on), null);
  assert.equal(announcement(off, on), 'connected');
  assert.equal(announcement(on, off), 'disconnected');
  assert.equal(announcement(on, low), 'lowBattery');
  assert.equal(announcement(low, low), null);
});

test('connected needs the glasses session open too (linkManager)', () => {
  const ok = glassesStatusView(summary(), { link: { status: 'connected', paused: false, reason: null } });
  assert.equal(ok.key, 'connected');
  const opening = glassesStatusView(summary(), { link: { status: 'connecting', paused: false, reason: null } });
  assert.equal(opening.key, 'connecting');
  assert.equal(opening.hero, 'waiting');
  const dropped = glassesStatusView(summary(), { link: { status: 'disconnected', paused: false, reason: 'DEVICE_DISCONNECTED' } });
  assert.equal(dropped.key, 'connecting');
  const failed = glassesStatusView(summary(), { link: { status: 'error', paused: false, reason: 'CAPABILITY_DENIED' } });
  assert.equal(failed.key, 'error');
  assert.equal(failed.action, 'refresh');
  assert.equal(failed.linkReason, 'CAPABILITY_DENIED');
  // Glasses off: still "not nearby", whatever the session says.
  assert.equal(glassesStatusView(summary({ status: 'registered_no_glasses' }), { link: { status: 'error', paused: false, reason: 'X' } }).key, 'not_nearby');
});
