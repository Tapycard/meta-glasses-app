// Aman settings kept on this phone (AsyncStorage). Small, shared by the Awareness and call screens.
// - speech: what the wearer hears: English (default) or Arabic. ('both' is no longer offered.)
// - wearerPhone: this phone is the one with the glasses (the blind user's). It answers family
//   video calls by itself (auto-answer) and never rings for calls the wearer made.
// - watchAlert: also send the existing "Find watch" command on urgent warnings (real watch alert).
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SpeechLanguage } from './phrases.en.ts';

export type AmanSettings = { speech: SpeechLanguage; wearerPhone: boolean; watchAlert: boolean; handsFree: boolean; autoVideo: boolean;
  // Text-to-speech voice per language (identifier); null = Tapy picks the clearest installed voice.
  voiceEn: string | null; voiceAr: string | null };

const KEY = 'aman:settings:v1';
// handsFree: while Awareness is on, the wearer asks questions out loud (no button).
// autoVideo: a family call turns the glasses camera on by itself (no capture-button hold needed).
export const DEFAULT_SETTINGS: AmanSettings = { speech: 'en', wearerPhone: false, watchAlert: false, handsFree: true, autoVideo: true, voiceEn: null, voiceAr: null };

let current: AmanSettings = DEFAULT_SETTINGS;
let loaded: Promise<AmanSettings> | null = null;
const listeners = new Set<(s: AmanSettings) => void>();

export function loadSettings(): Promise<AmanSettings> {
  if (!loaded) {
    loaded = AsyncStorage.getItem(KEY)
      .then((raw) => {
        const saved = raw ? JSON.parse(raw) : {};
        current = { ...DEFAULT_SETTINGS, ...saved };
        if (current.speech === 'both') current.speech = 'en';
        listeners.forEach((l) => l(current));
        return current;
      })
      .catch(() => current);
  }
  return loaded;
}

export function getSettings(): AmanSettings {
  return current;
}

export async function updateSettings(patch: Partial<AmanSettings>): Promise<AmanSettings> {
  await loadSettings();
  current = { ...current, ...patch };
  listeners.forEach((l) => l(current));
  await AsyncStorage.setItem(KEY, JSON.stringify(current)).catch(() => {});
  return current;
}

// For non-React code (voiceOut.ts). Returns an unsubscribe function.
export function onSettingsChange(fn: (s: AmanSettings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useAmanSettings(): AmanSettings {
  const [s, setS] = useState(current);
  useEffect(() => {
    listeners.add(setS);
    void loadSettings().then(setS);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s;
}

export const SPEECH_LABELS: Record<SpeechLanguage, string> = {
  both: 'English + العربية',
  en: 'English',
  ar: 'العربية',
};
