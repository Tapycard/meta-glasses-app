import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_STATE,
  canSpeakOnGlasses,
  pickActiveDevice,
  summarize,
  type GlassesDevice,
  type GlassesState,
} from './glassesState.ts';

const glasses = (overrides: Partial<GlassesDevice> = {}): GlassesDevice => ({
  id: 'g1',
  name: 'Ray-Ban Meta',
  type: 'RAYBAN_META',
  link: 'CONNECTED',
  compatibility: 'COMPATIBLE',
  don: 'DONNED',
  hinge: 'OPEN',
  battery: 80,
  charging: 'NOT_CHARGING',
  thermal: 'NONE',
  ...overrides,
});

const registered = (devices: GlassesDevice[]): GlassesState => ({
  ...EMPTY_STATE,
  initialized: true,
  registration: 'REGISTERED',
  devices,
});

test('SDK not initialized is an sdk_error', () => {
  assert.equal(summarize(EMPTY_STATE).status, 'sdk_error');
});

test('registration states map to connection status', () => {
  const base = { ...EMPTY_STATE, initialized: true };
  assert.equal(summarize({ ...base, registration: 'UNAVAILABLE' }).status, 'unavailable');
  assert.equal(summarize({ ...base, registration: 'AVAILABLE' }).status, 'ready_to_connect');
  assert.equal(summarize({ ...base, registration: 'REGISTERING' }).status, 'connecting');
  assert.equal(summarize({ ...base, registration: 'UNREGISTERING' }).status, 'disconnecting');
});

test('registered without a connected device is registered_no_glasses', () => {
  assert.equal(summarize(registered([])).status, 'registered_no_glasses');
  assert.equal(
    summarize(registered([glasses({ link: 'DISCONNECTED' })])).status,
    'registered_no_glasses',
  );
});

test('registered with a connected device is connected', () => {
  assert.equal(summarize(registered([glasses()])).status, 'connected');
});

test('prefers the connected device over others', () => {
  const picked = pickActiveDevice([
    glasses({ id: 'off', link: 'DISCONNECTED' }),
    glasses({ id: 'on', link: 'CONNECTED' }),
    glasses({ id: 'mid', link: 'CONNECTING' }),
  ]);
  assert.equal(picked?.id, 'on');
  assert.equal(pickActiveDevice([]), null);
});

test('worn and folded follow don and hinge, unknown stays null', () => {
  assert.equal(summarize(registered([glasses({ don: 'DONNED' })])).worn, true);
  assert.equal(summarize(registered([glasses({ don: 'DOFFED' })])).worn, false);
  assert.equal(summarize(registered([glasses({ don: 'UNKNOWN' })])).worn, null);
  assert.equal(summarize(registered([glasses({ hinge: 'CLOSED' })])).folded, true);
  assert.equal(summarize(registered([glasses({ hinge: 'OPEN' })])).folded, false);
  assert.equal(summarize(registered([glasses({ hinge: 'UNKNOWN' })])).folded, null);
});

test('battery 0 means unknown', () => {
  assert.equal(summarize(registered([glasses({ battery: 0 })])).batteryPercent, null);
  assert.equal(summarize(registered([glasses({ battery: 42 })])).batteryPercent, 42);
});

test('overheating from SEVERE upwards', () => {
  assert.equal(summarize(registered([glasses({ thermal: 'MODERATE' })])).overheating, false);
  assert.equal(summarize(registered([glasses({ thermal: 'SEVERE' })])).overheating, true);
  assert.equal(summarize(registered([glasses({ thermal: 'SHUTDOWN' })])).overheating, true);
});

test('update required is flagged', () => {
  assert.equal(
    summarize(registered([glasses({ compatibility: 'DEVICE_UPDATE_REQUIRED' })])).needsUpdate,
    true,
  );
  assert.equal(summarize(registered([glasses()])).needsUpdate, false);
});

test('speak only when Glasses Mode is on, connected and worn', () => {
  const worn = summarize(registered([glasses()]));
  assert.equal(canSpeakOnGlasses(true, worn), true);
  assert.equal(canSpeakOnGlasses(false, worn), false);
  assert.equal(canSpeakOnGlasses(true, summarize(registered([glasses({ don: 'DOFFED' })]))), false);
  assert.equal(canSpeakOnGlasses(true, summarize(registered([glasses({ don: 'UNKNOWN' })]))), false);
  assert.equal(
    canSpeakOnGlasses(true, summarize(registered([glasses({ link: 'DISCONNECTED' })]))),
    false,
  );
});
