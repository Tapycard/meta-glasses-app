import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FRESH_WINDOW_MS, newAlertEvents, parseServerDate, type AlarmRecord, type AlertEvent } from './alarmEvents.ts';
import { DEDUP_MS, dedupKey, gateAlert, type GateContext } from './alertGate.ts';
import { MAX_WORDS, composeAlert, wordCount } from './composer.ts';
import { zoneExitEvents, zonesContaining, type ZoneRef } from './zoneExit.ts';

const NOW = Date.parse('2026-11-04T04:00:00Z');

const record = (overrides: Partial<AlarmRecord> = {}): AlarmRecord => ({
  uid: '97',
  imei: '860000019577765',
  date: '2026-11-04T03:58:00.1234567', // 2 min before NOW, server UTC without zone
  sos_state: '0',
  fell_state: '0',
  removing_state: '0',
  low_battery_state: '0',
  ...overrides,
});

const event = (kind: AlertEvent['kind']): AlertEvent => ({
  kind,
  watchId: '860000019577765',
  recordUid: '97',
  at: NOW,
});

const ctx = (overrides: Partial<GateContext> = {}): GateContext => ({
  glassesModeOn: true,
  glassesReady: true,
  now: NOW,
  lastSpokenAt: {},
  snoozedUntil: {},
  watchInsideZone: false,
  ...overrides,
});

// alarm records -> events

test('server dates without a zone are UTC', () => {
  assert.equal(parseServerDate('2026-11-04T03:58:00.1234567'), Date.parse('2026-11-04T03:58:00.123Z'));
  assert.equal(parseServerDate('2026-11-04T03:58:00Z'), Date.parse('2026-11-04T03:58:00Z'));
});

test('a fresh record yields one event per raised flag, most urgent first', () => {
  const events = newAlertEvents(record({ fell_state: '1', sos_state: '1' }), '96', NOW);
  assert.deepEqual(events.map((e) => e.kind), ['SOS', 'FALL']);
  assert.equal(events[0].watchId, '860000019577765');
});

test('an already handled record yields nothing', () => {
  assert.deepEqual(newAlertEvents(record({ sos_state: '1' }), '97', NOW), []);
});

test('old records are history, not alerts (first run after two months)', () => {
  const old = record({ uid: '96', sos_state: '1', date: '2026-09-01T05:44:49.6919500' });
  assert.deepEqual(newAlertEvents(old, null, NOW), []);
  const justStale = record({ sos_state: '1', date: new Date(NOW - FRESH_WINDOW_MS - 1000).toISOString() });
  assert.deepEqual(newAlertEvents(justStale, null, NOW), []);
});

test('missing or broken records yield nothing', () => {
  assert.deepEqual(newAlertEvents(null, null, NOW), []);
  assert.deepEqual(newAlertEvents(record({ sos_state: '1', date: 'not a date' }), null, NOW), []);
});

// gate

test('speaks SOS, fall and removed when Glasses Mode is on and glasses are worn', () => {
  for (const kind of ['SOS', 'FALL', 'REMOVED'] as const) {
    assert.deepEqual(gateAlert(event(kind), ctx()), { speak: true });
  }
});

test('phone only when Glasses Mode is off or glasses are not worn', () => {
  assert.deepEqual(gateAlert(event('SOS'), ctx({ glassesModeOn: false })), {
    speak: false,
    reason: 'glasses_mode_off',
  });
  assert.deepEqual(gateAlert(event('SOS'), ctx({ glassesReady: false })), {
    speak: false,
    reason: 'glasses_not_worn',
  });
});

test('dedups the same alert for 10 minutes', () => {
  const spoken = { [dedupKey(event('FALL'))]: NOW - DEDUP_MS + 1000 };
  assert.deepEqual(gateAlert(event('FALL'), ctx({ lastSpokenAt: spoken })), {
    speak: false,
    reason: 'duplicate',
  });
  const expired = { [dedupKey(event('FALL'))]: NOW - DEDUP_MS };
  assert.deepEqual(gateAlert(event('FALL'), ctx({ lastSpokenAt: expired })), { speak: true });
  // A different kind is not a duplicate.
  assert.deepEqual(gateAlert(event('SOS'), ctx({ lastSpokenAt: spoken })), { speak: true });
});

test('"not now" snoozes non-urgent alerts but never SOS', () => {
  const snoozedUntil = { '860000019577765': NOW + 60_000 };
  assert.deepEqual(gateAlert(event('REMOVED'), ctx({ snoozedUntil })), { speak: false, reason: 'snoozed' });
  assert.deepEqual(gateAlert(event('SOS'), ctx({ snoozedUntil })), { speak: true });
});

test('low battery is spoken only when the watch is known to be outside a zone', () => {
  assert.deepEqual(gateAlert(event('BATTERY_LOW'), ctx({ watchInsideZone: false })), { speak: true });
  assert.deepEqual(gateAlert(event('BATTERY_LOW'), ctx({ watchInsideZone: true })), {
    speak: false,
    reason: 'inside_zone',
  });
  assert.deepEqual(gateAlert(event('BATTERY_LOW'), ctx({ watchInsideZone: null })), {
    speak: false,
    reason: 'inside_zone',
  });
});

// spoken lines

test('every alert line is at most 20 words and ends with an instruction, in both languages', () => {
  const longName = 'Sara Abdullah';
  for (const language of ['en', 'ar'] as const) {
    for (const kind of ['SOS', 'FALL', 'REMOVED', 'BATTERY_LOW', 'VITALS_HIGH', 'ZONE_EXIT'] as const) {
      const line = composeAlert({ ...event(kind), zoneName: kind === 'ZONE_EXIT' ? 'Grandma House' : undefined }, longName, language);
      assert.ok(wordCount(line) <= MAX_WORDS, `${language} ${kind}: ${wordCount(line)} words`);
      assert.ok(line.includes(longName), `${language} ${kind} names the wearer`);
      assert.match(line, /[.?؟]$/, `${language} ${kind} ends a sentence`);
    }
  }
});

test('lines are answer-first and in the requested language', () => {
  assert.match(composeAlert(event('SOS'), 'Sara', 'en'), /^SOS from Sara\./);
  assert.match(composeAlert(event('FALL'), 'Sara', 'en'), /^Possible fall for Sara\./);
  assert.match(composeAlert(event('SOS'), 'سارة', 'ar'), /^نداء استغاثة من سارة\./);
  assert.doesNotMatch(composeAlert(event('SOS'), 'سارة', 'ar'), /[A-Za-z]/);
  // Vitals are spoken without any numbers.
  assert.doesNotMatch(composeAlert(event('VITALS_HIGH'), 'Sara', 'en'), /\d/);
  assert.doesNotMatch(composeAlert(event('VITALS_HIGH'), 'سارة', 'ar'), /\d/);
});

// zone exit

const zones: ZoneRef[] = [
  { id: 'z1', name: 'School', lat: 25.2, lng: 55.3, radius: 300 },
  { id: 'z2', name: 'Home', lat: 25.3, lng: 55.4, radius: 200 },
];

test('zone exit: only marked zones, never on the first check', () => {
  assert.deepEqual(zonesContaining(25.2005, 55.3005, zones), ['z1']);
  assert.deepEqual(zoneExitEvents('w', undefined, [], zones, { z1: true }, NOW), []); // baseline
  const exits = zoneExitEvents('w', ['z1', 'z2'], [], zones, { z1: true }, NOW);
  assert.deepEqual(exits.map((e) => [e.kind, e.zoneName]), [['ZONE_EXIT', 'School']]); // z2 not marked
  assert.deepEqual(zoneExitEvents('w', ['z1'], ['z1'], zones, { z1: true }, NOW), []); // still inside
});

test('zone exit is silent when the caregiver is within 100 m, and dedups per zone', () => {
  const exit: AlertEvent = { ...event('ZONE_EXIT'), zoneId: 'z1', zoneName: 'School' };
  assert.deepEqual(gateAlert(exit, ctx({ caregiverDistanceM: 60 })), { speak: false, reason: 'caregiver_nearby' });
  assert.deepEqual(gateAlert(exit, ctx({ caregiverDistanceM: 400 })), { speak: true });
  assert.deepEqual(gateAlert(exit, ctx({ caregiverDistanceM: null })), { speak: true });
  const other: AlertEvent = { ...exit, zoneId: 'z2', zoneName: 'Home' };
  assert.notEqual(dedupKey(exit), dedupKey(other));
  assert.equal(composeAlert(exit, 'Sara', 'en'), 'Sara left School. Say "directions" or "call".');
  assert.equal(composeAlert(exit, 'سارة', 'ar'), 'سارة برّا School الحين. قول «الاتجاهات» أو «اتصل».');
});
