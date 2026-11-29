// Decides whether an alert is spoken on the glasses or left to the normal phone push.
// Rules from CLAUDE.md "Alert gate".
import type { AlertEvent } from './alarmEvents';

export const DEDUP_MS = 10 * 60 * 1000;

export type GateContext = {
  glassesModeOn: boolean;
  // Registered, connected and worn (canSpeakOnGlasses).
  glassesReady: boolean;
  now: number;
  // Last time each alert kind was spoken per watch: key `${watchId}:${kind}`.
  lastSpokenAt: Record<string, number>;
  // "Not now" snooze per watch (never applies to SOS).
  snoozedUntil: Record<string, number>;
  // Whether the watch is inside a safe zone; null when unknown.
  watchInsideZone: boolean | null;
  // Caregiver's distance to the watch in metres; null when unknown (no phone location).
  caregiverDistanceM?: number | null;
};

export type GateDecision =
  | { speak: true }
  | {
      speak: false;
      reason: 'glasses_mode_off' | 'glasses_not_worn' | 'duplicate' | 'snoozed' | 'inside_zone' | 'caregiver_nearby';
    };

export const CAREGIVER_NEARBY_M = 100;

export const dedupKey = (event: AlertEvent) =>
  event.zoneId ? `${event.watchId}:${event.kind}:${event.zoneId}` : `${event.watchId}:${event.kind}`;

export function gateAlert(event: AlertEvent, ctx: GateContext): GateDecision {
  if (!ctx.glassesModeOn) return { speak: false, reason: 'glasses_mode_off' };
  if (!ctx.glassesReady) return { speak: false, reason: 'glasses_not_worn' };

  const last = ctx.lastSpokenAt[dedupKey(event)];
  if (last !== undefined && ctx.now - last < DEDUP_MS) return { speak: false, reason: 'duplicate' };

  if (event.kind !== 'SOS' && (ctx.snoozedUntil[event.watchId] ?? 0) > ctx.now) {
    return { speak: false, reason: 'snoozed' };
  }

  // Low battery is only worth interrupting for when the watch is outside a safe zone.
  if (event.kind === 'BATTERY_LOW' && ctx.watchInsideZone !== false) {
    return { speak: false, reason: 'inside_zone' };
  }

  // No need to announce a zone exit to a caregiver who is right there.
  if (event.kind === 'ZONE_EXIT' && ctx.caregiverDistanceM != null && ctx.caregiverDistanceM < CAREGIVER_NEARBY_M) {
    return { speak: false, reason: 'caregiver_nearby' };
  }

  return { speak: true };
}
