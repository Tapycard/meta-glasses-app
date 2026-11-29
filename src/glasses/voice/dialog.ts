// Voice session manager (pure). One utterance or silence in, one reply out.
// Rules (CLAUDE.md): reply in the language the user spoke; explicit yes/no only before CALL;
// directions need no confirm; repair = 2 short reprompts, then hand off to the phone;
// silence = rephrase, restate, stop; stop words end the session.
// Lines that need live data (WHERE/STATUS) come back as an action; the app fetches the facts,
// composes the line with answers.ts and reports it back with remember() for "again".
import type { GlassesLanguage } from '../composer.ts';
import { parseIntent, type IntentType, type VoiceWatch } from './intents.ts';
import { spokenName, templatesFor } from './answers.ts';

export type DialogState = {
  phase: 'listening' | 'confirmCall' | 'ended';
  language: GlassesLanguage;
  focusWatchId: string | null; // the watch the conversation is about
  pending: IntentType | null; // waiting for a name ("Which watch?")
  misses: number;
  silences: number;
  lastLine: string | null;
};

export type DialogAction =
  | { type: 'answerWhere'; watchId: string }
  | { type: 'answerStatus'; watchId: string }
  | { type: 'openDirections'; watchId: string }
  | { type: 'placeCall'; watchId: string }
  | { type: 'ack'; watchId: string | null }
  | { type: 'snooze'; watchId: string }
  | { type: 'handoff' };

export type DialogStep = {
  state: DialogState;
  say: string | null; // null when the app composes the line from an action
  action: DialogAction | null;
  listen: boolean; // open the microphone again after speaking
};

export type DialogInput = { kind: 'heard'; text: string } | { kind: 'silence' };

export function startDialog(language: GlassesLanguage, focusWatchId: string | null = null): DialogState {
  return { phase: 'listening', language, focusWatchId, pending: null, misses: 0, silences: 0, lastLine: null };
}

// Record the line the app actually spoke (for AGAIN).
export const remember = (state: DialogState, line: string): DialogState => ({ ...state, lastLine: line });

const NEEDS_WATCH: IntentType[] = ['WHERE', 'STATUS', 'DIRECTIONS', 'CALL', 'NOT_NOW'];

export function stepDialog(state: DialogState, input: DialogInput, watches: VoiceWatch[]): DialogStep {
  const byId = (id: string | null) => watches.find((w) => w.id === id) ?? null;

  if (input.kind === 'silence') {
    const language = state.language;
    const t = templatesFor(language);
    const name = exampleName(state, watches, language);
    const silences = state.silences + 1;
    if (state.phase === 'confirmCall') {
      // Never call on silence. Ask once more, then stop.
      if (silences === 1) return say({ ...state, silences }, t.confirmCall(focusName(state, watches, language)), true);
      return end({ ...state, silences }, t.stopped());
    }
    if (silences === 1) return say({ ...state, silences }, t.silence1(name), true);
    if (silences === 2) return say({ ...state, silences }, t.silence2(), true);
    return end({ ...state, silences }, t.stopped());
  }

  const intent = parseIntent(input.text, watches);
  const language = intent.language;
  const t = templatesFor(language);
  let next: DialogState = { ...state, language, silences: 0 };

  if (intent.type === 'STOP') return end(next, t.stopped());

  // Explicit yes/no before a call. Repeating "call" is not a yes: the question is asked again.
  if (state.phase === 'confirmCall') {
    const watchId = state.focusWatchId;
    if (intent.type === 'YES' && watchId && (!intent.watchId || intent.watchId === watchId)) {
      return { state: { ...next, phase: 'ended', misses: 0 }, say: null, action: { type: 'placeCall', watchId }, listen: false };
    }
    if (intent.type === 'NO') return say({ ...next, phase: 'listening', misses: 0 }, t.callCancelled(), true);
    if (intent.type === 'UNKNOWN' || intent.type === 'YES' || (intent.type === 'CALL' && (!intent.watchId || intent.watchId === watchId))) {
      const misses = state.misses + 1;
      if (misses > 2) return handoff({ ...next, misses }, t.handoff());
      return say({ ...next, misses }, t.confirmCall(focusName(state, watches, language)), true);
    }
    next = { ...next, phase: 'listening' }; // another command replaces the call question
  }

  let type: IntentType = intent.type;
  // "Which watch?" was asked: a bare name answers it.
  if (state.pending && intent.watchId && (type === 'WHERE' || type === 'UNKNOWN')) type = state.pending;

  if (type === 'UNKNOWN' || type === 'YES' || type === 'NO') {
    const misses = state.misses + 1;
    const name = exampleName(next, watches, language);
    if (misses === 1) return say({ ...next, misses }, t.reprompt1(name), true);
    if (misses === 2) return say({ ...next, misses }, t.reprompt2(name), true);
    return handoff({ ...next, misses }, t.handoff());
  }

  next = { ...next, misses: 0, pending: null };

  if (type === 'AGAIN') return say(next, next.lastLine ?? t.nothingToRepeat(), true);

  if (type === 'ACK') {
    return { state: { ...next, phase: 'ended' }, say: t.ack(), action: { type: 'ack', watchId: next.focusWatchId }, listen: false };
  }

  let watchId = intent.watchId ?? next.focusWatchId ?? (watches.length === 1 ? watches[0].id : null);
  if (NEEDS_WATCH.includes(type) && !watchId) {
    const [a, b] = watches.map((w) => spokenName(w, language));
    if (!a) return handoff(next, t.handoff());
    return say({ ...next, pending: type }, t.whichWatch(a, b ?? a), true);
  }
  watchId = watchId as string;
  next = { ...next, focusWatchId: watchId };
  const name = spokenName(byId(watchId)!, language);

  switch (type) {
    case 'WHERE':
      return { state: next, say: null, action: { type: 'answerWhere', watchId }, listen: true };
    case 'STATUS':
      return { state: next, say: null, action: { type: 'answerStatus', watchId }, listen: true };
    case 'DIRECTIONS':
      return { state: { ...next, phase: 'ended' }, say: t.directions(name), action: { type: 'openDirections', watchId }, listen: false };
    case 'CALL':
      return say({ ...next, phase: 'confirmCall' }, t.confirmCall(name), true);
    case 'NOT_NOW':
      return { state: { ...next, phase: 'ended' }, say: t.notNow(name), action: { type: 'snooze', watchId }, listen: false };
    default:
      return handoff(next, t.handoff());
  }
}

function say(state: DialogState, line: string, listen: boolean): DialogStep {
  return { state: { ...state, lastLine: line }, say: line, action: null, listen };
}

function end(state: DialogState, line: string): DialogStep {
  return { state: { ...state, phase: 'ended', lastLine: line }, say: line, action: null, listen: false };
}

function handoff(state: DialogState, line: string): DialogStep {
  return { state: { ...state, phase: 'ended', lastLine: line }, say: line, action: { type: 'handoff' }, listen: false };
}

function focusName(state: DialogState, watches: VoiceWatch[], language: GlassesLanguage): string {
  const w = watches.find((x) => x.id === state.focusWatchId);
  return w ? spokenName(w, language) : '';
}

function exampleName(state: DialogState, watches: VoiceWatch[], language: GlassesLanguage): string {
  const w = watches.find((x) => x.id === state.focusWatchId) ?? watches[0];
  return w ? spokenName(w, language) : language === 'ar' ? 'سارة' : 'Sara';
}
