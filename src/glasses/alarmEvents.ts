// Turns the watch's latest alarm record (GET /api/alarm-datatransfer/{device_id}) into alert events.
// The backend keeps one record per alarm with "0"/"1" flags and an increasing uid.

export type AlarmRecord = {
  uid: string;
  imei: string;
  date: string; // server time, UTC, without a zone suffix
  sos_state?: string;
  fell_state?: string;
  removing_state?: string;
  low_battery_state?: string;
};

// VITALS_HIGH: spoken without numbers (approved 4 Nov). Not produced from the alarm record yet;
// the backend has no abnormal-vitals alarm, so nothing emits it until that exists.
// ZONE_EXIT: derived on the phone from the watch location and the account's geofences
// (see zoneExit.ts), only for zones the caregiver marked "speak on glasses".
export type AlertKind = 'SOS' | 'FALL' | 'REMOVED' | 'BATTERY_LOW' | 'VITALS_HIGH' | 'ZONE_EXIT';

export type AlertEvent = {
  kind: AlertKind;
  watchId: string;
  recordUid: string;
  at: number; // epoch ms
  zoneId?: string; // ZONE_EXIT only
  zoneName?: string; // ZONE_EXIT only
};

// Records older than this are history, not something to announce.
export const FRESH_WINDOW_MS = 10 * 60 * 1000;

// Most urgent first; a record can carry several flags.
const FLAGS: [keyof AlarmRecord, AlertKind][] = [
  ['sos_state', 'SOS'],
  ['fell_state', 'FALL'],
  ['removing_state', 'REMOVED'],
  ['low_battery_state', 'BATTERY_LOW'],
];

export function parseServerDate(date: string): number {
  const hasZone = /([zZ]|[+-]\d\d:?\d\d)$/.test(date);
  return Date.parse(hasZone ? date : `${date}Z`);
}

// Returns the events in a record we have not handled yet. `lastSeenUid` is the uid of the
// last record processed for this watch (null on first run).
export function newAlertEvents(
  record: AlarmRecord | null | undefined,
  lastSeenUid: string | null,
  now: number,
): AlertEvent[] {
  if (!record?.uid || record.uid === lastSeenUid) return [];
  const at = parseServerDate(record.date);
  if (Number.isNaN(at) || now - at > FRESH_WINDOW_MS) return [];
  return FLAGS.filter(([flag]) => record[flag] === '1').map(([, kind]) => ({
    kind,
    watchId: record.imei,
    recordUid: record.uid,
    at,
  }));
}
