// ZONE_EXIT detection (pure). The backend has no zone-exit flag in the alarm record, so on each
// push the phone compares which of the account's geofences contain the watch now with the last
// check. Only zones the caregiver marked "speak on glasses" produce an alert.
import type { AlertEvent } from './alarmEvents.ts';
import { distanceMeters, type Zone } from './voice/answers.ts';

export type ZoneRef = Zone & { id: string };

export function zonesContaining(lat: number, lng: number, zones: ZoneRef[]): string[] {
  return zones.filter((z) => z.radius > 0 && distanceMeters(lat, lng, z.lat, z.lng) <= z.radius).map((z) => z.id);
}

// previous: zone ids the watch was in at the last check (undefined = first check, baseline only).
export function zoneExitEvents(
  watchId: string,
  previous: string[] | undefined,
  current: string[],
  zones: ZoneRef[],
  spokenZones: Record<string, boolean>,
  at: number,
): AlertEvent[] {
  if (!previous) return [];
  return previous
    .filter((id) => !current.includes(id) && spokenZones[id])
    .map((id) => zones.find((z) => z.id === id))
    .filter((z): z is ZoneRef => !!z)
    .map((z) => ({ kind: 'ZONE_EXIT', watchId, recordUid: `zone-${z.id}-${at}`, at, zoneId: z.id, zoneName: z.name }));
}
