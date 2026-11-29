// Live facts about a watch from existing Tapy endpoints (no new backend contract):
// GET /api/devices/{id} (location, battery, status) and GET /api/geofence/list/{id}.
import { getGeofence, getLocationData } from '../../services/api';
import { parseServerDate } from './alarmEvents';
import type { WatchFacts } from './voice/answers';
import type { ZoneRef } from './zoneExit';

const ONLINE_WINDOW_MS = 10 * 60 * 1000;

export async function fetchFacts(watchId: string): Promise<{ facts: WatchFacts | null; zones: ZoneRef[] }> {
  let facts: WatchFacts | null = null;
  let zones: ZoneRef[] = [];
  try {
    const response = await getLocationData(watchId);
    const device = response?.data?.[0];
    if (device) {
      const loc = device.location ?? {};
      const lat = parseFloat(loc.latitude);
      const lng = parseFloat(loc.longitude);
      const valid = Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0;
      const locationAt = loc.created_at ? parseServerDate(String(loc.created_at)) : NaN;
      const lastActive = device.last_active ? parseServerDate(String(device.last_active)) : NaN;
      const battery = parseInt(device.battery_percentage, 10);
      const status = String(device.status ?? '').toLowerCase();
      facts = {
        lat: valid ? lat : null,
        lng: valid ? lng : null,
        locationAt: valid && Number.isFinite(locationAt) ? locationAt : null,
        lastActiveAt: Number.isFinite(lastActive) ? lastActive : null,
        online: status === 'online' || (Number.isFinite(lastActive) && Date.now() - lastActive < ONLINE_WINDOW_MS),
        battery: Number.isFinite(battery) ? battery : null,
        address: typeof loc.address === 'string' ? loc.address : null,
      };
    }
  } catch (error) {
    console.warn('Glasses: location fetch failed', error);
  }
  try {
    const list = (await getGeofence(watchId))?.data ?? [];
    zones = list
      .filter((z: any) => z?.status !== false)
      .map((z: any) => ({
        id: String(z.uid ?? z.id ?? z.name),
        name: String(z.name ?? ''),
        lat: parseFloat(z.lat),
        lng: parseFloat(z.lng),
        radius: Number(z.radius),
      }))
      .filter((z: ZoneRef) => z.name && Number.isFinite(z.lat) && Number.isFinite(z.lng) && z.radius > 0);
  } catch (error) {
    console.warn('Glasses: geofence fetch failed', error);
  }
  return { facts, zones };
}
