// Glasses alerts and voice answers: earcon, then the line, through the central voice queue
// (voiceOut.ts). While the glasses are the phone's Bluetooth audio output both play on the glasses;
// otherwise on the phone speaker.
import type { GlassesLanguage } from './composer';
import { voice, type VoicePriority, type VoiceSource } from './voiceOut.ts';

// Pre-load once so the earcon starts immediately when an alert arrives.
export function preloadEarcon() {
  void voice.preload();
}

// The "I'm listening" cue before the microphone opens.
export async function playEarcon(): Promise<void> {
  await voice.earcon('glasses');
}

// Resolves when the line was spoken (or dropped / replaced by something more urgent), so the
// caller can open the microphone afterwards.
export async function speakOnGlasses(
  text: string,
  language: GlassesLanguage,
  priority: VoicePriority = 'system',
  source: VoiceSource = 'voice',
): Promise<void> {
  await voice.say({ priority, source, lines: [{ text, lang: language }], earcon: 'glasses' });
}
