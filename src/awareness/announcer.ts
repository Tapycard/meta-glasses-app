// Awareness lines, through the central voice queue (src/glasses/voiceOut.ts): glasses speaker
// while the glasses are the phone's Bluetooth audio output, otherwise the phone speaker.
// - urgent  → 'safety': interrupts everything but a call prompt; urgent earcon + distinct
//   vibration + watch alert (real "Find watch" command if the user turned it on, otherwise a
//   SIMULATED toast).
// - system  → 'system' (failures, start/stop, on-request answers): waits its turn, never dropped.
// - awareness / scene → 'info': dropped if anything is already being spoken (no stale backlog).
import { Vibration } from 'react-native';
import Toast from 'react-native-toast-message';
import { voice, type VoicePriority } from '../glasses/voiceOut.ts';
import { getSettings } from './amanSettings.ts';
import { sendWatchAlert } from './watchAlert.ts';

// immediate / approaching: the distance-based safety layer (safety.ts). urgent: stairs (cloud).
export type Priority = 'immediate' | 'approaching' | 'urgent' | 'system' | 'awareness' | 'scene';
export type Line = { text: string; lang: 'en' | 'ar' };

// Distinct patterns: urgent = three long pulses; awareness = one short tap.
export const URGENT_VIBRATION = [0, 400, 150, 400, 150, 400];
const AWARENESS_VIBRATION = [0, 80];

const TO_VOICE: Record<Priority, VoicePriority> = { immediate: 'immediate', approaching: 'safety', urgent: 'safety', system: 'system', awareness: 'info', scene: 'info' };

function urgentEffects() {
  Vibration.vibrate(URGENT_VIBRATION);
  if (getSettings().watchAlert) {
    void sendWatchAlert(); // real "Find watch" command (opt-in); shows its own honest toast
  } else {
    // No "vibrate now" command for the Tapy watch; never claim it vibrated.
    Toast.show({
      type: 'info',
      text1: 'SIMULATED: watch vibration',
      text2: 'Demo only. No command was sent to the watch.',
      visibilityTime: 2500,
    });
  }
}

class Announcer {
  preload() {
    return voice.preload();
  }

  tick() {
    void voice.earcon('tick');
  }

  say(priority: Priority, text: string, lang: 'en' | 'ar' = 'en') {
    this.sayLines(priority, [{ text, lang }]);
  }

  // Speaks the lines one after the other (e.g. English, then the same line in Arabic).
  sayLines(priority: Priority, lines: Line[], onStart?: () => void) {
    if (lines.length === 0) return;
    const warning = priority === 'urgent' || priority === 'immediate';
    void voice.say({
      priority: TO_VOICE[priority],
      source: 'awareness',
      lines,
      earcon: warning ? 'urgent' : priority === 'approaching' || priority === 'awareness' ? 'aware' : null,
      // The same warning twice in a row is said once.
      dedupeKey: warning || priority === 'approaching' ? `${priority}:${lines[0].text}` : undefined,
      // A warning or system line that waited is stale: the user has moved.
      ttlMs: priority === 'approaching' ? 2000 : priority === 'system' ? 8000 : undefined,
      rate: priority === 'immediate' ? 1.2 : priority === 'approaching' ? 1.1 : undefined,
      onStart: () => {
        if (warning) urgentEffects();
        else if (priority === 'approaching' || priority === 'awareness') Vibration.vibrate(AWARENESS_VIBRATION);
        onStart?.();
      },
    });
  }

  // Awareness stopped: drop its lines only (a call prompt or SOS alert keeps playing).
  stop() {
    voice.stopSource('awareness');
    Vibration.cancel();
  }
}

export const announcer = new Announcer();
