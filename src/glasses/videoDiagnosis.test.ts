import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagnoseVideo } from './videoDiagnosis.ts';
import { EMPTY_STATE, type GlassesDevice, type GlassesState } from './glassesState.ts';

const device: GlassesDevice = {
  id: 'g1',
  name: 'Ray-Ban Meta',
  type: 'RAYBAN_META',
  link: 'CONNECTED',
  compatibility: 'COMPATIBLE',
  don: 'DONNED',
  hinge: 'OPEN',
  battery: 80,
  charging: 'NOT_CHARGING',
  thermal: 'NORMAL',
};
const registered: GlassesState = { ...EMPTY_STATE, initialized: true, registration: 'REGISTERED', devices: [device] };
const cam = { session: 'STOPPED', stream: 'STOPPED', error: null, framesReceived: 0 };

test('asks to connect when not registered', () => {
  assert.match(diagnoseVideo({ ...registered, registration: 'AVAILABLE' }, cam, true).step, /Connect Meta glasses/);
});
test('points at Developer Mode and versions when no device is visible', () => {
  const d = diagnoseVideo({ ...registered, devices: [] }, cam, true);
  assert.equal(d.ok, false);
  assert.match(d.step, /Developer Mode/);
  assert.match(d.step, /V290/);
});
test('asks for a glasses update', () => {
  const d = diagnoseVideo({ ...registered, devices: [{ ...device, compatibility: 'DEVICE_UPDATE_REQUIRED' }] }, cam, true);
  assert.match(d.step, /Update the glasses/);
});
test('asks to unfold and wear', () => {
  assert.match(diagnoseVideo({ ...registered, devices: [{ ...device, hinge: 'CLOSED' }] }, cam, true).step, /Open the glasses/);
  assert.match(diagnoseVideo({ ...registered, devices: [{ ...device, don: 'DOFFED' }] }, cam, true).step, /Put the glasses on/);
});
test('reports paused, errors and live', () => {
  assert.match(diagnoseVideo(registered, { ...cam, session: 'STARTED', stream: 'PAUSED' }, true).step, /Tap the side/);
  assert.match(diagnoseVideo(registered, { ...cam, error: 'Permission denied.' }, true).step, /Permission denied/);
  assert.equal(diagnoseVideo(registered, { ...cam, session: 'STARTED', stream: 'STREAMING', framesReceived: 5 }, true).ok, true);
});
