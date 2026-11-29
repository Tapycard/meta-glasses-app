// SAFETY layer (P3B): distance-based obstacle warnings from the on-device detector. Pure and
// unit-tested. Runs on every detector result (several a second, no network), so a warning is
// spoken well under a second after the picture.
//
// Detector output (EfficientDet-Lite0, COCO): label + score + box (0..1 of the upright frame).
// From that, per object:
//   position  from the box centre: left / slightly left / ahead / slightly right / right
//   distance  pinhole estimate from the box height and a typical real height per object
//             (tunable: TYPICAL_HEIGHT_M, CAMERA_VFOV_DEG). A box cut off at the bottom is closer
//             than it looks, so it is treated as at most CUT_OFF_MAX_M away.
//   inPath    the box overlaps the walking corridor in front of the user
// Warnings only for objects in the path AND within WARN_DISTANCE_M:
//   IMMEDIATE (≤ IMMEDIATE_DISTANCE_M) "Stop. Chair directly ahead. Step left."
//   APPROACHING (≤ WARN_DISTANCE_M)   "Table ahead, about 2 metres. Bear right."
// Further away = not a warning (descriptions only). Object named first; "obstacle" only if unknown.
// No spam: one warning per object until its tier or side changes, or COOLDOWN_MS passes.
// APPROACHING needs CONFIRM_FRAMES frames in a row (detector flicker); IMMEDIATE fires at once.

import type { Detection } from './onDevice/detections.ts';

export const WARN_DISTANCE_M = 2.5;
export const IMMEDIATE_DISTANCE_M = 1.0;
export const COOLDOWN_MS = 4500;
export const CONFIRM_FRAMES = 2;
export const MIN_SCORE = 0.45;
// Ray-Ban Meta stream, portrait: roughly this vertical field of view. Tune on the real glasses.
export const CAMERA_VFOV_DEG = 75;
export const CUT_OFF_MAX_M = 1.0;
// Walking corridor: the part of the view straight ahead (fractions of the frame width).
export const PATH_LEFT = 0.3;
export const PATH_RIGHT = 0.7;

// Typical real heights (metres) of things that block the way. Anything else is ignored here
// (cups, phones, books… are not obstacles; they belong in descriptions).
export const TYPICAL_HEIGHT_M: Record<string, number> = {
  person: 1.65,
  bicycle: 1.0,
  motorcycle: 1.1,
  car: 1.5,
  bus: 3.0,
  truck: 3.0,
  'fire hydrant': 0.7,
  'stop sign': 2.2,
  'parking meter': 1.3,
  bench: 0.8,
  dog: 0.55,
  chair: 0.9,
  couch: 0.85,
  'potted plant': 0.7,
  bed: 0.6,
  'dining table': 0.75,
  toilet: 0.75,
  tv: 0.6,
  refrigerator: 1.75,
  oven: 0.9,
  sink: 0.9,
  suitcase: 0.65,
};

const SPOKEN_EN: Record<string, string> = {
  person: 'Person',
  'dining table': 'Table',
  couch: 'Sofa',
  'potted plant': 'Plant',
  tv: 'TV',
  'fire hydrant': 'Fire hydrant',
  'stop sign': 'Sign post',
  'parking meter': 'Post',
  refrigerator: 'Fridge',
};
const SPOKEN_AR: Record<string, string> = {
  person: 'شخص',
  bicycle: 'سيكل',
  motorcycle: 'دراجة نارية',
  car: 'سيارة',
  bus: 'باص',
  truck: 'شاحنة',
  'fire hydrant': 'حنفية حريق',
  'stop sign': 'عمود',
  'parking meter': 'عمود',
  bench: 'كرسي طويل',
  dog: 'كلب',
  chair: 'كرسي',
  couch: 'كنبة',
  'potted plant': 'زرعة',
  bed: 'سرير',
  'dining table': 'طاولة',
  toilet: 'حمام',
  tv: 'تلفزيون',
  refrigerator: 'ثلاجة',
  oven: 'فرن',
  sink: 'مغسلة',
  suitcase: 'شنطة',
};

export type Position = 'left' | 'slightly_left' | 'ahead' | 'slightly_right' | 'right';
export type Tier = 'immediate' | 'approaching';

export type SafetyObject = { label: string; score: number; position: Position; distanceM: number; inPath: boolean };
export type SafetyWarning = { tier: Tier; object: SafetyObject; en: string; ar: string };

type Track = {
  tier: Tier | null;
  position: Position;
  seen: number; // frames in a row inside the warning zone
  seenAt: number; // last frame the object was detected
  saidAt: number;
  lastSaidTier?: Tier;
  lastSaidPosition?: Position;
};
// An object the detector misses for a moment keeps its history (no repeat after a flicker).
export const FORGET_MS = 3000;
export type SafetyState = { tracks: Record<string, Track> };
export const INITIAL_SAFETY: SafetyState = { tracks: {} };

export function positionOf(centerX: number): Position {
  if (centerX < 0.2) return 'left';
  if (centerX < 0.4) return 'slightly_left';
  if (centerX <= 0.6) return 'ahead';
  if (centerX <= 0.8) return 'slightly_right';
  return 'right';
}

// Pinhole estimate: distance = real height / (box height × 2·tan(vfov/2)).
export function estimateDistanceM(label: string, box: Detection['box']): number | null {
  const real = TYPICAL_HEIGHT_M[label];
  if (!real) return null;
  const h = Math.max(0.02, box.bottom - box.top);
  let d = real / (h * 2 * Math.tan(((CAMERA_VFOV_DEG / 2) * Math.PI) / 180));
  if (box.bottom >= 0.97) d = Math.min(d, CUT_OFF_MAX_M); // cut off at the bottom: right in front
  return Math.round(d * 10) / 10;
}

export function toObjects(detections: Detection[]): SafetyObject[] {
  const out: SafetyObject[] = [];
  for (const det of detections) {
    if (det.score < MIN_SCORE) continue;
    const distanceM = estimateDistanceM(det.label, det.box);
    if (distanceM === null) continue;
    const center = (det.box.left + det.box.right) / 2;
    const inPath = det.box.left < PATH_RIGHT && det.box.right > PATH_LEFT;
    out.push({ label: det.label, score: det.score, position: positionOf(center), distanceM, inPath });
  }
  return out;
}

function tierOf(o: SafetyObject): Tier | null {
  if (!o.inPath) return null;
  if (o.distanceM <= IMMEDIATE_DISTANCE_M) return 'immediate';
  if (o.distanceM <= WARN_DISTANCE_M) return 'approaching';
  return null;
}

// Step away from the side the object is on (ahead: towards the side with more room).
function stepSide(o: SafetyObject): 'left' | 'right' {
  return o.position === 'left' || o.position === 'slightly_left' ? 'right' : o.position === 'ahead' ? 'left' : 'left';
}

function aboutMetres(d: number): number {
  return Math.max(1, Math.round(d * 2) / 2); // nearest half metre, at least 1
}

const POS_EN: Record<Position, string> = {
  left: 'on your left',
  slightly_left: 'slightly left',
  ahead: 'ahead',
  slightly_right: 'slightly right',
  right: 'on your right',
};
const POS_AR: Record<Position, string> = {
  left: 'على يسارك',
  slightly_left: 'شوي على اليسار',
  ahead: 'قدامك',
  slightly_right: 'شوي على اليمين',
  right: 'على يمينك',
};

export function warningText(tier: Tier, o: SafetyObject): { en: string; ar: string } {
  const nameEn = SPOKEN_EN[o.label] ?? (o.label ? o.label[0].toUpperCase() + o.label.slice(1) : 'Obstacle');
  const nameAr = SPOKEN_AR[o.label] ?? 'عائق';
  const side = stepSide(o);
  const sideAr = side === 'left' ? 'يسار' : 'يمين';
  if (tier === 'immediate') {
    const where = o.position === 'ahead' ? 'directly ahead' : POS_EN[o.position];
    const whereAr = o.position === 'ahead' ? 'قدامك على طول' : POS_AR[o.position];
    return { en: `Stop. ${nameEn} ${where}. Step ${side}.`, ar: `قف. ${nameAr} ${whereAr}. روح ${sideAr}.` };
  }
  const m = aboutMetres(o.distanceM);
  const mAr = m === 1 ? 'متر' : m === 2 ? 'مترين' : `${m} متر`;
  return {
    en: `${nameEn} ${POS_EN[o.position]}, about ${m} metre${m === 1 ? '' : 's'}. Bear ${side}.`,
    ar: `${nameAr} ${POS_AR[o.position]}، تقريباً ${mAr}. ميّل ${sideAr}.`,
  };
}

// One detector result → at most one warning (the most urgent, closest object in the path).
export function stepSafety(state: SafetyState, detections: Detection[], now: number): { state: SafetyState; warning: SafetyWarning | null; objects: SafetyObject[] } {
  const objects = toObjects(detections);
  const tracks: Record<string, Track> = {};
  for (const [label, t] of Object.entries(state.tracks)) {
    if (now - t.seenAt < FORGET_MS) tracks[label] = { ...t, seen: 0, tier: null };
  }
  let best: { tier: Tier; o: SafetyObject } | null = null;

  for (const o of objects) {
    const tier = tierOf(o);
    const prev = state.tracks[o.label];
    const seen = tier ? (prev && prev.tier !== null ? prev.seen + 1 : 1) : 0;
    // Several objects of one kind (two chairs): keep the closest one's track this frame.
    if (tracks[o.label]?.seenAt === now && tracks[o.label].tier && (!tier || tracks[o.label].tier === 'immediate')) continue;
    tracks[o.label] = { ...prev, tier, position: o.position, seen, seenAt: now, saidAt: prev?.saidAt ?? -Infinity };
    if (!tier) continue;
    if (tier === 'approaching' && seen < CONFIRM_FRAMES) continue;
    const rank = tier === 'immediate' ? 2 : 1;
    if (!best || rank > (best.tier === 'immediate' ? 2 : 1) || (rank === (best.tier === 'immediate' ? 2 : 1) && o.distanceM < best.o.distanceM)) {
      best = { tier, o };
    }
  }

  if (!best) return { state: { tracks }, warning: null, objects };

  const prev = state.tracks[best.o.label];
  const lastTier = prev?.lastSaidTier;
  const sameAsBefore = prev && lastTier === best.tier && prev.lastSaidPosition === best.o.position;
  const cooled = !prev || now - prev.saidAt >= COOLDOWN_MS;
  const escalated = best.tier === 'immediate' && lastTier !== 'immediate';
  if (sameAsBefore && !cooled) return { state: { tracks }, warning: null, objects };
  if (!sameAsBefore && !escalated && prev && now - prev.saidAt < 1500) {
    // A side change within 1.5 s is detector jitter, not news.
    return { state: { tracks }, warning: null, objects };
  }

  const text = warningText(best.tier, best.o);
  tracks[best.o.label] = { ...tracks[best.o.label], saidAt: now, lastSaidTier: best.tier, lastSaidPosition: best.o.position };
  return { state: { tracks }, warning: { tier: best.tier, object: best.o, ...text }, objects };
}
