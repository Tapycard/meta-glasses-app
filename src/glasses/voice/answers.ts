// Builds the spoken answers from existing Tapy data (live location, geofences, battery).
// Pure: the app fetches the facts, this only decides the words.
import type { GlassesLanguage } from '../composer.ts';
import { voiceTemplatesAr } from '../templates.ar.ts';
import { voiceTemplatesEn, type BatteryWord } from '../templates.en.ts';
import type { VoiceWatch } from './intents.ts';

export type Zone = { name: string; lat: number; lng: number; radius: number };

export type WatchFacts = {
  lat: number | null;
  lng: number | null;
  locationAt: number | null; // epoch ms of the last fix
  online: boolean;
  lastActiveAt: number | null;
  battery: number | null; // percent; spoken only as a word, never a number
  address?: string | null; // only used when discreet mode is off
};

export const templatesFor = (language: GlassesLanguage) => (language === 'ar' ? voiceTemplatesAr : voiceTemplatesEn);

// The name to say in this language: the first name written in that script, else the first name.
export function spokenName(watch: VoiceWatch, language: GlassesLanguage): string {
  const arabic = (n: string) => /[؀-ۿ]/.test(n);
  const fit = watch.names.find((n) => (language === 'ar' ? arabic(n) : !arabic(n)));
  return (fit ?? watch.names[0] ?? '').trim();
}

export function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// Smallest safe zone that contains the point, or null.
export function zoneAt(lat: number, lng: number, zones: Zone[]): Zone | null {
  return (
    zones
      .filter((z) => z.radius > 0 && distanceMeters(lat, lng, z.lat, z.lng) <= z.radius)
      .sort((a, b) => a.radius - b.radius)[0] ?? null
  );
}

export function batteryWord(percent: number | null): BatteryWord {
  if (percent === null || Number.isNaN(percent)) return 'unknown';
  if (percent < 15) return 'very_low';
  if (percent < 30) return 'low';
  return 'good';
}

const minutesSince = (at: number, now: number) => Math.max(0, Math.round((now - at) / 60000));

// Keep a spoken address short: the first part, at most 6 words.
const shortAddress = (address: string) => address.split(/[,،]/)[0].trim().split(/\s+/).slice(0, 6).join(' ');

export function composeWhere(
  name: string,
  facts: WatchFacts | null,
  zones: Zone[],
  language: GlassesLanguage,
  options: { now: number; discreet: boolean },
): string {
  const t = templatesFor(language);
  if (!facts || facts.lat === null || facts.lng === null || facts.locationAt === null) return t.noLocation(name);
  const ago = t.ago(minutesSince(facts.locationAt, options.now));
  const zone = zoneAt(facts.lat, facts.lng, zones);
  if (zone) return t.whereZone(name, zone.name.trim(), ago);
  if (!options.discreet && facts.address?.trim()) return t.whereAddress(name, shortAddress(facts.address), ago);
  return t.whereOutside(name, ago);
}

export function composeStatus(name: string, facts: WatchFacts | null, language: GlassesLanguage, now: number): string {
  const t = templatesFor(language);
  if (!facts) return t.noLocation(name);
  if (!facts.online) {
    const at = facts.lastActiveAt ?? facts.locationAt;
    return t.statusOffline(name, at === null ? t.battery.unknown : t.ago(minutesSince(at, now)));
  }
  return t.statusOnline(name, t.battery[batteryWord(facts.battery)]);
}
