// Turns validated frame analyses into what should be said, applying the CLAUDE.md rules:
// - URGENT (obstacle ahead and near, stairs): confidence >= 0.7 in 2 consecutive frames, or a
//   single frame at >= 0.85 (approved 5 Nov, to cut delay). Demo mode: always 1 frame. Repeated only after the hazard has been gone for 2 frames, or
//   every 8 s while it stays in view.
// - AWARENESS (waving, person approaching): at most once per 10 s per event type.
// - SCENE (auto describe): only when the scene has clearly changed, at most every 20 s, and
//   never in the same frame as a warning.
// Pure and deterministic; the controller feeds it one analysis per frame.
import type { AwarenessLanguage, Phrases, SpeechLanguage } from './phrases.en.ts';
import { phrasesFor } from './phrases.ts';
import type { EventType, FrameAnalysis, FrameEvent } from './types.ts';

export const URGENT_CONFIDENCE = 0.7;
export const URGENT_SINGLE_FRAME_CONFIDENCE = 0.85;
export const AWARENESS_CONFIDENCE = 0.6;
export const URGENT_REPEAT_MS = 8000;
export const AWARENESS_COOLDOWN_MS = 10_000;
export const SCENE_MIN_GAP_MS = 20_000;
const CLEAR_FRAMES = 2;

export type SpokenLine = { text: string; lang: AwarenessLanguage };

export type Announcement = {
  priority: 'urgent' | 'awareness' | 'scene';
  // First line (kept for logs and tests). `lines` has every language, spoken in order.
  text: string;
  lang: AwarenessLanguage;
  // 'both' = English, then the same line in Arabic straight after. Scene captions are English
  // only here; the controller adds the Arabic translation before speaking.
  lines: SpokenLine[];
  event?: FrameEvent;
};

export function languagesOf(language: SpeechLanguage | undefined): AwarenessLanguage[] {
  return language === 'both' ? ['en', 'ar'] : [language ?? 'en'];
}

// One announcement from a template, in each requested language.
function announce(
  priority: Announcement['priority'],
  langs: AwarenessLanguage[],
  pick: (p: Phrases) => string,
  event?: FrameEvent,
): Announcement {
  const lines = langs.map((lang) => ({ lang, text: pick(phrasesFor(lang)) }));
  return { priority, text: lines[0].text, lang: lines[0].lang, lines, event };
}

type HazardType = 'obstacle_ahead' | 'stairs';

// rearmed: the hazard has been out of view for CLEAR_FRAMES since it was last announced.
type HazardState = { streak: number; missing: number; rearmed: boolean; announcedAt: number | null };

export type EngineState = {
  hazards: Record<HazardType, HazardState>;
  awarenessAt: Partial<Record<EventType, number>>;
  sceneAt: number | null;
  lastScene: string | null;
};

export function initialEngineState(): EngineState {
  const hazard = (): HazardState => ({ streak: 0, missing: CLEAR_FRAMES, rearmed: true, announcedAt: null });
  return { hazards: { obstacle_ahead: hazard(), stairs: hazard() }, awarenessAt: {}, sceneAt: null, lastScene: null };
}

export type EngineOptions = { demoMode: boolean; autoDescribe: boolean; language?: SpeechLanguage };

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter((w) => w.length > 2));
}

// Jaccard similarity of meaningful words; "a box in a hallway" vs "a cardboard box in the hallway" ≈ similar.
export function sceneSimilarity(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  if (x.size === 0 && y.size === 0) return 1;
  let common = 0;
  for (const w of x) if (y.has(w)) common++;
  return common / (x.size + y.size - common);
}

function isUrgentCandidate(event: FrameEvent): event is FrameEvent & { type: HazardType } {
  if (event.confidence < URGENT_CONFIDENCE) return false;
  if (event.type === 'stairs') return true;
  return event.type === 'obstacle_ahead' && event.distance === 'near' && event.direction === 'ahead';
}

export function processFrame(
  previous: EngineState,
  analysis: FrameAnalysis,
  now: number,
  options: EngineOptions,
): { state: EngineState; announcements: Announcement[] } {
  const state: EngineState = {
    hazards: {
      obstacle_ahead: { ...previous.hazards.obstacle_ahead },
      stairs: { ...previous.hazards.stairs },
    },
    awarenessAt: { ...previous.awarenessAt },
    sceneAt: previous.sceneAt,
    lastScene: previous.lastScene,
  };
  const announcements: Announcement[] = [];
  const needed = options.demoMode ? 1 : 2;
  const langs = languagesOf(options.language);

  // Urgent hazards
  for (const type of ['stairs', 'obstacle_ahead'] as HazardType[]) {
    const hazard = state.hazards[type];
    const seen = analysis.events.find((e) => e.type === type && isUrgentCandidate(e));
    if (!seen) {
      hazard.streak = 0;
      hazard.missing += 1;
      if (hazard.missing >= CLEAR_FRAMES) hazard.rearmed = true;
      continue;
    }
    hazard.streak += 1;
    hazard.missing = 0;
    const sure = seen.confidence >= URGENT_SINGLE_FRAME_CONFIDENCE;
    if (hazard.streak < (sure ? 1 : needed)) continue;
    const due = hazard.rearmed || hazard.announcedAt === null || now - hazard.announcedAt >= URGENT_REPEAT_MS;
    if (due) {
      hazard.rearmed = false;
      hazard.announcedAt = now;
      announcements.push(announce('urgent', langs, (p) => (type === 'stairs' ? p.stairs : p.obstacle), seen));
    }
  }
  // One urgent line at a time: stairs first (listed first above).
  if (announcements.length > 1) announcements.splice(1);

  // Awareness: never alongside an urgent warning.
  if (announcements.length === 0) {
    for (const event of analysis.events) {
      if (event.type !== 'waving' && event.type !== 'person_approaching') continue;
      if (event.confidence < AWARENESS_CONFIDENCE) continue;
      const last = state.awarenessAt[event.type];
      if (last !== undefined && now - last < AWARENESS_COOLDOWN_MS) continue;
      state.awarenessAt[event.type] = now;
      announcements.push(
        announce('awareness', langs, (p) => (event.type === 'waving' ? p.waving(event.direction) : p.approaching(event.direction)), event),
      );
      break; // one line per frame
    }
  }

  // Everyday awareness: describe the scene when it has clearly changed.
  if (options.autoDescribe && announcements.length === 0 && analysis.scene) {
    const changed = state.lastScene === null || sceneSimilarity(state.lastScene, analysis.scene) < 0.5;
    const gapOk = state.sceneAt === null || now - state.sceneAt >= SCENE_MIN_GAP_MS;
    if (changed && gapOk) {
      state.sceneAt = now;
      state.lastScene = analysis.scene;
      announcements.push({ priority: 'scene', text: analysis.scene, lang: 'en', lines: [{ text: analysis.scene, lang: 'en' }] });
    }
  }

  return { state, announcements };
}
