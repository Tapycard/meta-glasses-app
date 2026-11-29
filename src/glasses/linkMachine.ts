// Glasses link = the DAT device session, kept open whether the camera is on or off.
// Pure and unit-tested: given the latest SDK snapshot and our retry bookkeeping, decide what the
// link manager should do next (open / close / wait / nothing) and what the screens should show.
//
// Why a session of its own: the camera (Awareness, video calls) and, later, the capture button
// are capabilities that attach to a STARTED session. Before, the session lived inside the camera,
// so stopping the camera dropped the glasses connection.

// DAT DeviceSessionState names, plus STOPPED when there is no session object.
export type SessionStateName = 'IDLE' | 'STARTING' | 'STARTED' | 'PAUSED' | 'STOPPING' | 'STOPPED';
// DAT LinkState of the first linked device (Bluetooth link between phone and glasses), or null.
export type DeviceLinkName = 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED' | null;

// What the native module reports (GlassesLink.kt snapshot()). Read straight from the SDK on every
// call, so a refresh is a real check, not a cached flag.
export type LinkSnapshot = {
  initialized: boolean;
  registered: boolean;
  session: SessionStateName;
  device: DeviceLinkName;
  errorCode: string | null; // DeviceSessionError name, e.g. DEVICE_DISCONNECTED
  error: string | null; // its description
  opens: number; // sessions opened since the app started
};

export type LinkStatus = 'connected' | 'connecting' | 'disconnected' | 'error';

export type LinkView = {
  status: LinkStatus;
  paused: boolean; // session paused on the glasses (single tap): still connected
  reason: string | null; // DeviceSessionError name behind 'error' / the last drop
};

export type RetryState = {
  attempt: number; // opens since the link was last STARTED (0 = none yet)
  nextAt: number | null; // when the next open is due (ms), or null when nothing is scheduled
};

export type LinkStep = { action: 'open' | 'close' | 'wait' | 'none'; retry: RetryState };

export const HEARTBEAT_MS = 5000;
export const BACKOFF_MS = [1000, 2000, 4000, 8000, 16000, 30000];
export const MAX_BACKOFF_MS = BACKOFF_MS[BACKOFF_MS.length - 1];
// An open that has not reached STARTED after this long is treated as failed (retry).
export const OPEN_TIMEOUT_MS = 20000;

// Errors the user must fix (Meta AI permission, update, the glasses app). Retrying fast will not
// help, so these retry at the slowest rate and show 'error'.
const NEEDS_USER = new Set([
  'CAPABILITY_DENIED',
  'DAT_APP_ON_THE_GLASSES_UPDATE_REQUIRED',
  'INSUFFICIENT_SDK_VERSION',
  'DWA_UNAVAILABLE',
  'THERMAL_CRITICAL',
  'THERMAL_EMERGENCY',
  'BATTERY_CRITICAL',
  'PEAK_POWER_SHUTDOWN',
  'NOT_INITIALIZED',
]);

export const EMPTY_SNAPSHOT: LinkSnapshot = {
  initialized: false,
  registered: false,
  session: 'STOPPED',
  device: null,
  errorCode: null,
  error: null,
  opens: 0,
};

export const NO_RETRY: RetryState = { attempt: 0, nextAt: null };

export function needsUser(errorCode: string | null): boolean {
  return !!errorCode && NEEDS_USER.has(errorCode);
}

// Delay before open number `attempt` (1-based): 0 for the first, then 1 s, 2 s, 4 s … 30 s.
export function backoffDelay(attempt: number, errorCode: string | null = null): number {
  if (needsUser(errorCode)) return MAX_BACKOFF_MS;
  if (attempt <= 1) return 0;
  return BACKOFF_MS[Math.min(attempt - 2, BACKOFF_MS.length - 1)];
}

function isOpen(session: SessionStateName): boolean {
  return session === 'STARTED' || session === 'PAUSED';
}

function isOpening(session: SessionStateName): boolean {
  return session === 'IDLE' || session === 'STARTING';
}

// What the screens show.
export function linkView(snap: LinkSnapshot, retry: RetryState = NO_RETRY): LinkView {
  if (!snap.initialized) return { status: 'error', paused: false, reason: snap.errorCode ?? 'NOT_INITIALIZED' };
  if (!snap.registered) return { status: 'disconnected', paused: false, reason: null };
  if (isOpen(snap.session)) return { status: 'connected', paused: snap.session === 'PAUSED', reason: null };
  if (isOpening(snap.session)) return { status: 'connecting', paused: false, reason: null };
  if (needsUser(snap.errorCode)) return { status: 'error', paused: false, reason: snap.errorCode };
  // Dropped: while the glasses' Bluetooth link is up and we are retrying, that is "connecting".
  if (retry.nextAt !== null && snap.device !== 'DISCONNECTED') return { status: 'connecting', paused: false, reason: snap.errorCode };
  if (retry.attempt >= 3 && snap.errorCode) return { status: 'error', paused: false, reason: snap.errorCode };
  return { status: 'disconnected', paused: false, reason: snap.errorCode };
}

// One heartbeat / state change: what to do now.
//   wanted   = the app wants the glasses connected (registered, app in the foreground).
//   openedAt = when the current open started (for OPEN_TIMEOUT_MS), or null.
export function nextStep(snap: LinkSnapshot, retry: RetryState, now: number, wanted: boolean, openedAt: number | null = null): LinkStep {
  if (!wanted || !snap.initialized || !snap.registered) {
    return { action: snap.session === 'STOPPED' ? 'none' : 'close', retry: NO_RETRY };
  }
  if (isOpen(snap.session)) return { action: 'none', retry: NO_RETRY };
  if (isOpening(snap.session) || snap.session === 'STOPPING') {
    if (openedAt !== null && now - openedAt > OPEN_TIMEOUT_MS) {
      // Stuck opening: close it; the next step schedules a retry.
      return { action: 'close', retry };
    }
    return { action: 'wait', retry };
  }
  // STOPPED and wanted: open now, or schedule / wait for the next open.
  if (retry.nextAt === null) {
    const attempt = retry.attempt + 1;
    const delay = backoffDelay(attempt, snap.errorCode);
    if (delay === 0) return { action: 'open', retry: { attempt, nextAt: null } };
    return { action: 'wait', retry: { attempt: retry.attempt, nextAt: now + delay } };
  }
  if (now >= retry.nextAt) return { action: 'open', retry: { attempt: retry.attempt + 1, nextAt: null } };
  return { action: 'wait', retry };
}

// Pull-to-refresh / Refresh button: forget the backoff and try right away.
export function refreshRetry(): RetryState {
  return NO_RETRY;
}
