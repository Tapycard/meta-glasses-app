// Runs one voice conversation: cue → listen → dialog → (fetch facts, act) → speak → repeat.
// Reuses existing Tapy data (device location/battery, geofences) and the existing speaker.
// Speaks only when Glasses Mode is on and the glasses are worn (same gate as alerts).
import { Linking } from 'react-native';
import Storage from '../../../utils/storage';
import { getState } from '../../../modules/tapy-glasses';
import type { GlassesLanguage } from '../composer';
import { getDiscreet, getGlassesMode, snoozeWatch, watches as accountWatches } from '../glassesAlerts';
import { canSpeakOnGlasses, summarize } from '../glassesState';
import { playEarcon, speakOnGlasses } from '../speaker';
import { composeStatus, composeWhere, spokenName, templatesFor } from './answers';
import { fetchFacts } from '../watchFacts';
import { remember, startDialog, stepDialog, type DialogAction } from './dialog';
import type { VoiceWatch } from './intents';
import { listenOnce, stopListening, type HeardResult } from './listener';
import { isValidPhone, loadProfiles, toVoiceWatches, type VoiceProfiles } from './watchProfiles';

export type VoiceEvent =
  | { type: 'listening'; language: GlassesLanguage }
  | { type: 'heard'; text: string }
  | { type: 'silence' }
  | { type: 'said'; text: string }
  | { type: 'error'; reason: string; message: string }
  | { type: 'ended' };

export type VoiceOptions = {
  language: GlassesLanguage;
  allowNetwork: boolean;
  focusWatchId?: string | null;
  discreet?: boolean; // default: the saved Discreet mode setting
  followUp?: boolean; // started right after a spoken alert: silence or errors end quietly
  onEvent: (event: VoiceEvent) => void;
};

let running = false;
let cancelled = false;

export const isVoiceRunning = () => running;

export function stopVoiceSession() {
  cancelled = true;
  stopListening();
}

export async function voiceReady(): Promise<{ ok: boolean; reason?: string }> {
  if (!(await getGlassesMode())) return { ok: false, reason: 'glasses_mode_off' };
  if (!canSpeakOnGlasses(true, summarize(getState()))) return { ok: false, reason: 'glasses_not_worn' };
  return { ok: true };
}

async function watchNumber(watchId: string, profiles: VoiceProfiles): Promise<string | null> {
  const own = profiles[watchId]?.phone;
  if (own && isValidPhone(own)) return own.replace(/[\s-]/g, '');
  // Fallback: the single number the watch editor saves on this phone.
  const saved = await Storage.getItem('lastPhoneNumber');
  return typeof saved === 'string' && isValidPhone(saved) ? saved : null;
}

// Performs the action and returns the line to speak (or the dialog's own line).
async function act(
  action: DialogAction | null,
  line: string | null,
  language: GlassesLanguage,
  watchList: VoiceWatch[],
  profiles: VoiceProfiles,
  discreet: boolean,
): Promise<{ line: string; after?: () => Promise<void> }> {
  const t = templatesFor(language);
  if (!action) return { line: line ?? '' };
  const watch = 'watchId' in action ? watchList.find((w) => w.id === action.watchId) : undefined;
  const name = watch ? spokenName(watch, language) : '';

  switch (action.type) {
    case 'answerWhere': {
      const { facts, zones } = await fetchFacts(action.watchId);
      return { line: composeWhere(name, facts, zones, language, { now: Date.now(), discreet }) };
    }
    case 'answerStatus': {
      const { facts } = await fetchFacts(action.watchId);
      return { line: composeStatus(name, facts, language, Date.now()) };
    }
    case 'openDirections': {
      const { facts } = await fetchFacts(action.watchId);
      if (!facts || facts.lat === null || facts.lng === null) return { line: t.noLocation(name) };
      const { lat, lng } = facts;
      return {
        line: line ?? t.directions(name),
        after: async () => {
          const nav = `google.navigation:q=${lat},${lng}`;
          const web = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
          await Linking.openURL(nav).catch(() => Linking.openURL(web));
        },
      };
    }
    case 'placeCall': {
      const number = await watchNumber(action.watchId, profiles);
      if (!number) return { line: t.noNumber(name) };
      return { line: t.calling(name), after: async () => void (await Linking.openURL(`tel:${number}`).catch(() => {})) };
    }
    case 'snooze':
      await snoozeWatch(action.watchId);
      return { line: line ?? t.notNow(name) };
    case 'ack':
    case 'handoff':
    default:
      return { line: line ?? t.handoff() };
  }
}

export async function runVoiceSession(options: VoiceOptions): Promise<void> {
  if (running) return;
  running = true;
  cancelled = false;
  const emit = options.onEvent;
  const discreet = options.discreet ?? (await getDiscreet());
  let turns = 0;
  try {
    const profiles = await loadProfiles();
    const watchList = toVoiceWatches(await accountWatches(), profiles);
    let state = startDialog(options.language, options.focusWatchId ?? null);

    while (!cancelled) {
      await playEarcon();
      emit({ type: 'listening', language: state.language });
      // The recognizer listens in the language the conversation is in (chosen on the Talk button,
      // then whatever the user last spoke).
      const heard: HeardResult = await listenOnce(state.language, { allowNetwork: options.allowNetwork });
      if (cancelled) break;
      turns += 1;
      if (options.followUp && turns === 1 && heard.kind !== 'heard') {
        if (heard.kind === 'error') emit({ type: 'error', reason: heard.reason, message: heard.message });
        break; // no answer to the alert: stay quiet
      }
      if (heard.kind === 'error') {
        emit({ type: 'error', reason: heard.reason, message: heard.message });
        const line = templatesFor(state.language).handoff();
        await speakOnGlasses(line, state.language);
        emit({ type: 'said', text: line });
        break;
      }
      emit(heard.kind === 'heard' ? { type: 'heard', text: heard.text } : { type: 'silence' });

      const step = stepDialog(state, heard.kind === 'heard' ? { kind: 'heard', text: heard.text } : { kind: 'silence' }, watchList);
      const { line, after } = await act(step.action, step.say, step.state.language, watchList, profiles, discreet);
      state = remember(step.state, line);
      if (cancelled) break;
      if (line) {
        await speakOnGlasses(line, state.language);
        emit({ type: 'said', text: line });
      }
      if (after) await after();
      if (!step.listen) break;
    }
  } catch (error: any) {
    emit({ type: 'error', reason: 'failed', message: String(error?.message ?? error) });
  } finally {
    running = false;
    emit({ type: 'ended' });
  }
}
