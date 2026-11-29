// Family-initiated call on the wearer's phone: sound first, video only when the wearer holds the
// capture button (or taps the big "Start camera" button). Pure and unit-tested; GlassesCallScreen
// carries out the effects.
//
//   answered ──▶ waiting  "Family is calling. Hold the capture button to start the camera…"
//                  │  no hold for PROMPT_EVERY_MS → say it again (MAX_PROMPTS in total)
//                  │  still nothing             → gaveUp: "Video not started. You can keep talking…"
//                  │                                (family: "Rawda hasn't started the camera")
//                  ▼ hold (any time, also after gaveUp)
//               starting ── beep ──▶ on      (camera running, video sent)
//                              └──▶ denied   (Meta AI camera permission refused / camera failed)
//   glasses not connected at answer time ──▶ unavailable (talk only; the family is told)
//
// Holds while starting/on, and any short press, do nothing here (see captureButton.ts).
// The family side is told through a small in-call message (signal), no server change.

export type VideoPhase = 'idle' | 'waiting' | 'gaveUp' | 'starting' | 'on' | 'denied' | 'unavailable';

// What the family sees (sent as the in-call signal).
export type VideoSignal = 'waiting' | 'gaveUp' | 'starting' | 'on' | 'denied' | 'unavailable';

export type VideoState = { phase: VideoPhase; prompts: number; nextPromptAt: number | null };

export type VideoSay = 'prompt' | 'promptAgain' | 'gaveUp' | 'starting' | 'videoOn' | 'denied' | 'unavailable';

export type VideoEffects = {
  say?: VideoSay;
  signal?: VideoSignal;
  startCamera?: boolean;
  beep?: boolean; // the hold was recognised
};

export const PROMPT_EVERY_MS = 15_000;
export const MAX_PROMPTS = 3;

export const VIDEO_IDLE: VideoState = { phase: 'idle', prompts: 0, nextPromptAt: null };

type Step = { state: VideoState; effects: VideoEffects };

// The call was answered (sound is on).
export function videoAnswered(now: number, glassesReady: boolean): Step {
  if (!glassesReady) return { state: { phase: 'unavailable', prompts: 0, nextPromptAt: null }, effects: { say: 'unavailable', signal: 'unavailable' } };
  return { state: { phase: 'waiting', prompts: 1, nextPromptAt: now + PROMPT_EVERY_MS }, effects: { say: 'prompt', signal: 'waiting' } };
}

// Once a second while the call runs.
export function videoTick(state: VideoState, now: number): Step {
  if (state.phase !== 'waiting' || state.nextPromptAt === null || now < state.nextPromptAt) return { state, effects: {} };
  if (state.prompts < MAX_PROMPTS) {
    return { state: { ...state, prompts: state.prompts + 1, nextPromptAt: now + PROMPT_EVERY_MS }, effects: { say: 'promptAgain' } };
  }
  return { state: { ...state, phase: 'gaveUp', nextPromptAt: null }, effects: { say: 'gaveUp', signal: 'gaveUp' } };
}

// Capture button held (or the on-screen Start camera button).
export function videoHold(state: VideoState): Step {
  if (state.phase === 'waiting' || state.phase === 'gaveUp' || state.phase === 'denied') {
    return { state: { ...state, phase: 'starting', nextPromptAt: null }, effects: { beep: true, say: 'starting', signal: 'starting', startCamera: true } };
  }
  return { state, effects: {} };
}

export function videoStarted(state: VideoState): Step {
  if (state.phase !== 'starting') return { state, effects: {} };
  return { state: { ...state, phase: 'on' }, effects: { say: 'videoOn', signal: 'on' } };
}

export function videoFailed(state: VideoState): Step {
  if (state.phase !== 'starting') return { state, effects: {} };
  return { state: { ...state, phase: 'denied' }, effects: { say: 'denied', signal: 'denied' } };
}

// The capture button means "start video" only while a call waits for it.
export function wantsHold(state: VideoState): boolean {
  return state.phase === 'waiting' || state.phase === 'gaveUp' || state.phase === 'denied';
}
