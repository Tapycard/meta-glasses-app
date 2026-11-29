// Spoken alerts on the glasses. A push from the backend is the trigger; the watch's latest alarm
// record says what happened. The phone push itself is unchanged, so nothing is lost when the
// glasses stay silent.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import * as Location from 'expo-location';
import Storage from '../../utils/storage';
import { getAlarmDetails } from '../../services/api';
import { getState } from '../../modules/tapy-glasses';
import { newAlertEvents, type AlertEvent, type AlertKind } from './alarmEvents';
import { gateAlert, dedupKey, type GateDecision } from './alertGate';
import { composeAlert, type GlassesLanguage } from './composer';
import { canSpeakOnGlasses, summarize } from './glassesState';
import { speakOnGlasses } from './speaker';
import { distanceMeters } from './voice/answers';
import { fetchFacts } from './watchFacts';
import { zoneExitEvents, zonesContaining } from './zoneExit';

const MODE_KEY = 'glasses_mode';
const STATE_KEY = 'glasses_alert_state';
const SPOKEN_ZONES_KEY = 'glasses_spoken_zones';
const DISCREET_KEY = 'glasses_discreet';

export type Watch = { id: string; name: string };

type StoredState = {
  lastSeenUid: Record<string, string>;
  lastSpokenAt: Record<string, number>;
  snoozedUntil: Record<string, number>;
  zoneInside?: Record<string, string[]>; // watchId -> zone ids it was in at the last check
};

// Zones the caregiver marked "speak on glasses" (CLAUDE.md: only zones with alertOnGlasses).
export async function getSpokenZones(): Promise<Record<string, boolean>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(SPOKEN_ZONES_KEY)) ?? '{}');
  } catch {
    return {};
  }
}

export async function setSpokenZone(zoneId: string, on: boolean): Promise<Record<string, boolean>> {
  const zones = await getSpokenZones();
  if (on) zones[zoneId] = true;
  else delete zones[zoneId];
  await AsyncStorage.setItem(SPOKEN_ZONES_KEY, JSON.stringify(zones));
  return zones;
}

// Discreet mode: zone names only, never addresses. On unless turned off.
export async function getDiscreet(): Promise<boolean> {
  return (await AsyncStorage.getItem(DISCREET_KEY)) !== 'off';
}

export async function setDiscreet(on: boolean): Promise<void> {
  await AsyncStorage.setItem(DISCREET_KEY, on ? 'on' : 'off');
}

// The caregiver's last known phone position, if location permission was already given.
async function caregiverPosition(): Promise<{ lat: number; lng: number } | null> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 });
    return last ? { lat: last.coords.latitude, lng: last.coords.longitude } : null;
  } catch {
    return null;
  }
}

export async function getGlassesMode(): Promise<boolean> {
  return (await AsyncStorage.getItem(MODE_KEY)) === 'on';
}

export async function setGlassesMode(on: boolean): Promise<void> {
  await AsyncStorage.setItem(MODE_KEY, on ? 'on' : 'off');
}

async function loadState(): Promise<StoredState> {
  try {
    const raw = await AsyncStorage.getItem(STATE_KEY);
    if (raw) return { lastSeenUid: {}, lastSpokenAt: {}, snoozedUntil: {}, ...JSON.parse(raw) };
  } catch {}
  return { lastSeenUid: {}, lastSpokenAt: {}, snoozedUntil: {} };
}

async function language(): Promise<GlassesLanguage> {
  return (await AsyncStorage.getItem('app_language')) === 'ar' ? 'ar' : 'en';
}

// Every watch on the account, from the login data the rest of the app uses.
export async function watches(): Promise<Watch[]> {
  let userData = await Storage.getItem('loginUserData');
  if (typeof userData === 'string') userData = JSON.parse(userData);
  return (userData?.devices ?? [])
    .filter((d: any) => d?.device_id)
    .map((d: any) => ({ id: String(d.device_id), name: d.device_name || String(d.device_id) }));
}

async function speakIfAllowed(
  event: AlertEvent,
  watch: Watch,
  state: StoredState,
  glassesModeOn: boolean,
  where: { watchInsideZone: boolean | null; caregiverDistanceM: number | null } = { watchInsideZone: null, caregiverDistanceM: null },
): Promise<GateDecision> {
  const decision = gateAlert(event, {
    glassesModeOn,
    glassesReady: canSpeakOnGlasses(true, summarize(getState())),
    now: Date.now(),
    lastSpokenAt: state.lastSpokenAt,
    snoozedUntil: state.snoozedUntil,
    // Computed from the watch location and the account's geofences (null when unknown).
    watchInsideZone: where.watchInsideZone,
    caregiverDistanceM: where.caregiverDistanceM,
  });
  if (decision.speak) {
    state.lastSpokenAt[dedupKey(event)] = Date.now();
    const lang = await language();
    // SOS and falls are safety lines: they go before anything but a call prompt.
    const priority = event.kind === 'SOS' || event.kind === 'FALL' ? 'safety' : 'system';
    await speakOnGlasses(composeAlert(event, watch.name, lang), lang, priority, 'alerts');
    void listenForNextStep(watch.id, lang);
  }
  console.log('Glasses alert', event.kind, watch.id, JSON.stringify(decision));
  return decision;
}

let running: Promise<void> | null = null;

// Called for every incoming push. Cheap when Glasses Mode is off.
export function handlePushForGlasses(): Promise<void> {
  running ??= checkWatches().finally(() => {
    running = null;
  });
  return running;
}

async function checkWatches(): Promise<void> {
  try {
    const glassesModeOn = await getGlassesMode();
    const state = await loadState();
    const spokenZones = glassesModeOn ? await getSpokenZones() : {};
    const me = glassesModeOn ? await caregiverPosition() : null;
    state.zoneInside ??= {};
    for (const watch of await watches()) {
      const response = await getAlarmDetails(watch.id);
      const record = response?.data;
      const now = Date.now();
      const events = newAlertEvents(record, state.lastSeenUid[watch.id] ?? null, now);
      if (record?.uid) state.lastSeenUid[watch.id] = record.uid;

      let where: { watchInsideZone: boolean | null; caregiverDistanceM: number | null } = { watchInsideZone: null, caregiverDistanceM: null };
      if (glassesModeOn) {
        // Zone state from existing location + geofence data (only fetched while Glasses Mode is on).
        const { facts, zones } = await fetchFacts(watch.id);
        if (facts && facts.lat !== null && facts.lng !== null) {
          const inside = zonesContaining(facts.lat, facts.lng, zones);
          events.push(...zoneExitEvents(watch.id, state.zoneInside[watch.id], inside, zones, spokenZones, now));
          state.zoneInside[watch.id] = inside;
          where = {
            watchInsideZone: zones.length ? inside.length > 0 : null,
            caregiverDistanceM: me ? distanceMeters(me.lat, me.lng, facts.lat, facts.lng) : null,
          };
        }
      } else {
        // Off: forget the baseline so turning Glasses Mode on later does not announce old exits.
        delete state.zoneInside[watch.id];
      }
      // Gate even when Glasses Mode is off, so turning it on later does not replay old alarms.
      for (const event of events) await speakIfAllowed(event, watch, state, glassesModeOn, where);
    }
    await AsyncStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn('Glasses alert check failed', error);
  }
}

// Debug: runs a fake alert for the first watch through the real gate and speaker.
export async function simulateAlert(kind: AlertKind): Promise<GateDecision | null> {
  const [watch] = await watches();
  if (!watch) return null;
  const state = await loadState();
  const event: AlertEvent = { kind, watchId: watch.id, recordUid: `sim-${Date.now()}`, at: Date.now() };
  // Same zone/distance facts as a real push, so the low-battery and zone rules are exercised.
  let where: { watchInsideZone: boolean | null; caregiverDistanceM: number | null } = { watchInsideZone: null, caregiverDistanceM: null };
  const { facts, zones } = await fetchFacts(watch.id);
  const me = await caregiverPosition();
  if (facts && facts.lat !== null && facts.lng !== null) {
    const inside = zonesContaining(facts.lat, facts.lng, zones);
    where = {
      watchInsideZone: zones.length ? inside.length > 0 : null,
      caregiverDistanceM: me ? distanceMeters(me.lat, me.lng, facts.lat, facts.lng) : null,
    };
    if (kind === 'ZONE_EXIT') {
      const zone = zones.find((z) => inside.includes(z.id)) ?? zones[0];
      if (zone) Object.assign(event, { zoneId: zone.id, zoneName: zone.name });
    }
  }
  const decision = await speakIfAllowed(event, watch, state, await getGlassesMode(), where);
  await AsyncStorage.setItem(STATE_KEY, JSON.stringify(state));
  return decision;
}

// "Not now" (voice): snooze non-urgent spoken alerts for this watch. The gate never snoozes SOS.
export const SNOOZE_MS = 30 * 60 * 1000;
export async function snoozeWatch(watchId: string, now = Date.now()): Promise<void> {
  const state = await loadState();
  state.snoozedUntil[watchId] = now + SNOOZE_MS;
  await AsyncStorage.setItem(STATE_KEY, JSON.stringify(state));
}

// Hands-free next step after a spoken alert ("directions" / "call"). Only while the app is open:
// Android does not let a background push handler use the microphone. Errors and silence end
// quietly here, so an alert is never followed by a confusing extra line.
async function listenForNextStep(watchId: string, lang: GlassesLanguage): Promise<void> {
  if (AppState.currentState !== 'active') return;
  try {
    const { runVoiceSession, isVoiceRunning } = await import('./voice/voiceSession');
    if (isVoiceRunning()) return;
    await runVoiceSession({ language: lang, allowNetwork: false, focusWatchId: watchId, followUp: true, onEvent: () => {} });
  } catch (error) {
    console.warn('Glasses: follow-up listening failed', error);
  }
}
