// Spoken lines for Aman Awareness (English). Arabic: phrases.ar.ts, picked with phrasesFor().
// Every line is at most 12 words. Safety lines come from here, never from a model.
// Never identify people or describe faces.
import type { Direction } from './types.ts';

export const MAX_SPOKEN_WORDS = 12;

const SIDE: Record<Direction, string> = { left: 'on your left', ahead: 'ahead of you', right: 'on your right' };

export const PHRASES = {
  obstacle: 'Stop. Obstacle ahead.',
  stairs: 'Stop. Stairs ahead.',
  waving: (direction: Direction) => `Someone is waving at you, ${SIDE[direction]}.`,
  approaching: (direction: Direction) => `Someone is coming towards you, ${SIDE[direction]}.`,
  awarenessOn: 'Awareness on.',
  awarenessOff: 'Awareness off.',
  demoOn: 'Demo mode on.',
  demoOff: 'Demo mode off.',
  cameraOff: 'Camera off. Awareness paused.',
  noConnection: 'No connection. Awareness paused.',
  backOnline: 'Back online.',
  delayed: 'Analysis delayed.',
  notSure: "I'm not sure.",
  // Capture button: describe the surroundings (step 6).
  looking: 'Looking.',
  stillLooking: 'Still looking.',
  noGlasses: 'Glasses not connected. Connect them in the Tapy app.',
  noCamera: 'Camera not available. Try again in a moment.',
  describeOffline: 'No connection. Try again when you are online.',
  describeFailed: "Couldn't describe right now. Press again to retry.",
  voiceUnavailable: 'Voice questions are not available on this phone.',
};

export type AwarenessLanguage = 'en' | 'ar';
// What the wearer hears: one language, or 'both' = English first, then Arabic straight after.
export type SpeechLanguage = AwarenessLanguage | 'both';
export type Phrases = typeof PHRASES;
