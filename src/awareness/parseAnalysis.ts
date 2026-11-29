// Validates the model's JSON before anything is spoken. Anything malformed is rejected
// (treated as a failed analysis); out-of-range values are clamped or dropped.
import type { Direction, Distance, EventType, FrameAnalysis, FrameEvent } from './types.ts';

const EVENT_TYPES: readonly EventType[] = ['waving', 'person_approaching', 'obstacle_ahead', 'stairs', 'none'];
const DIRECTIONS: readonly Direction[] = ['left', 'ahead', 'right'];
const DISTANCES: readonly Distance[] = ['near', 'far'];
export const MAX_SCENE_WORDS = 12;

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value);
}

function parseEvent(raw: unknown): FrameEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  if (!oneOf(e.type, EVENT_TYPES)) return null;
  if (typeof e.confidence !== 'number' || !Number.isFinite(e.confidence)) return null;
  return {
    type: e.type,
    direction: oneOf(e.direction, DIRECTIONS) ? e.direction : 'ahead',
    distance: oneOf(e.distance, DISTANCES) ? e.distance : 'far',
    confidence: Math.min(1, Math.max(0, e.confidence)),
  };
}

export function limitWords(text: string, max: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= max) return words.join(' ');
  return words.slice(0, max).join(' ').replace(/[,;:]$/, '') + '.';
}

// Returns null when the response cannot be trusted at all.
export function parseAnalysis(raw: unknown): FrameAnalysis | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.events) || typeof r.scene !== 'string') return null;
  const events = r.events.map(parseEvent).filter((e): e is FrameEvent => e !== null && e.type !== 'none');
  return { events, scene: limitWords(r.scene, MAX_SCENE_WORDS) };
}
