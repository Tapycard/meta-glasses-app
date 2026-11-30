import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announcement, remotePart, syncView, toApply, type RemoteSettings } from './remoteSettings.ts';

const LOCAL: RemoteSettings = { speech: 'en', voiceEn: null, voiceAr: null, handsFree: true, autoVideo: true, watchAlert: false };

test('a newer family change is applied once', () => {
  const rec = { settings: { handsFree: false, speech: 'en' as const }, updatedAt: 200, source: 'family' as const };
  assert.deepEqual(toApply(LOCAL, rec, 100), { handsFree: false });
  assert.equal(toApply(LOCAL, rec, 200), null); // already applied
});

test("the wearer's own change is not applied back", () => {
  assert.equal(toApply(LOCAL, { settings: { handsFree: false }, updatedAt: 300, source: 'wearer' }, 100), null);
});

test('nothing different: nothing to apply', () => {
  assert.equal(toApply(LOCAL, { settings: { handsFree: true }, updatedAt: 300, source: 'family' }, 100), null);
  assert.equal(toApply(LOCAL, null, 0), null);
});

test('the wearer hears who changed what, in their language', () => {
  assert.equal(announcement({ handsFree: false, voiceEn: 'x' }, 'Mona', 'en'), 'Mona changed your settings: new voice, hands-free off.');
  assert.equal(announcement({ speech: 'ar' }, '', 'ar'), 'العائلة غيّر إعداداتك: اللغة عربي.');
});

test('family screen sync state', () => {
  assert.equal(syncView(null), 'neverSeen');
  assert.equal(syncView({ settings: {}, updatedAt: 200, appliedAt: 100, seenAt: 150 }), 'waiting');
  assert.equal(syncView({ settings: {}, updatedAt: 200, appliedAt: 200, seenAt: 250 }), 'applied');
});

test('remotePart keeps only the shared settings', () => {
  const s = remotePart({ ...LOCAL, wearerPhone: true } as any);
  assert.ok(!('wearerPhone' in s));
});
