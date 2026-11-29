// Failure states, always spoken, never silent (CLAUDE.md):
// - No network: "No connection. Awareness paused." once; re-check every 5 s; "Back online."
// - Analysis slow (> 4 s) or failed: "Analysis delayed." once, then earcon only. Spoken only
//   after 2 slow/failed results in a row (one slow answer on a moving phone is normal), and at
//   most once a minute, so a patchy connection doesn't repeat it over and over.
// Pure; the controller feeds it every analysis outcome and every health check.

export const SLOW_MS = 4000;
export const RECHECK_MS = 5000;
export const DELAYED_REPEAT_MS = 60_000;
const SLOW_IN_A_ROW = 2;

export type FailureState = { offline: boolean; delayedAnnounced: boolean; slowInARow: number; delayedAt: number | null };

export type FailureOutput = {
  say?: 'noConnection' | 'backOnline' | 'delayed';
  tick?: boolean; // play the quiet "still delayed" earcon instead of speaking
  pause?: boolean; // stop sending frames until a health check succeeds
};

export function initialFailureState(): FailureState {
  return { offline: false, delayedAnnounced: false, slowInARow: 0, delayedAt: null };
}

export type Outcome =
  | { ok: true; roundTripMs: number }
  | { ok: false; kind: 'network' | 'timeout' | 'server' | 'invalid' | 'busy'; roundTripMs: number };

export function onOutcome(state: FailureState, outcome: Outcome, now = Date.now()): { state: FailureState; output: FailureOutput } {
  if (!outcome.ok && outcome.kind === 'busy') return { state, output: {} }; // our own frame skip
  if (!outcome.ok && outcome.kind === 'network') {
    if (state.offline) return { state, output: { pause: true } };
    return { state: { ...state, offline: true }, output: { say: 'noConnection', pause: true } };
  }
  const slowOrFailed = !outcome.ok || outcome.roundTripMs > SLOW_MS;
  if (slowOrFailed) {
    const slowInARow = state.slowInARow + 1;
    const recentlySaid = state.delayedAt !== null && now - state.delayedAt < DELAYED_REPEAT_MS;
    if (state.delayedAnnounced || slowInARow < SLOW_IN_A_ROW || recentlySaid) {
      return { state: { ...state, slowInARow }, output: { tick: true } };
    }
    return { state: { ...state, slowInARow, delayedAnnounced: true, delayedAt: now }, output: { say: 'delayed' } };
  }
  return { state: { ...state, delayedAnnounced: false, slowInARow: 0 }, output: {} };
}

export function onHealth(state: FailureState, ok: boolean): { state: FailureState; output: FailureOutput } {
  if (ok && state.offline) return { state: { ...state, offline: false, delayedAnnounced: false, slowInARow: 0 }, output: { say: 'backOnline' } };
  if (!ok && !state.offline) return { state: { ...state, offline: true }, output: { say: 'noConnection', pause: true } };
  return { state, output: ok ? {} : { pause: true } };
}
