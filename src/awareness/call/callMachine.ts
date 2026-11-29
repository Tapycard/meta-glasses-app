// Video call reliability rules, shared by both call screens (wearer: GlassesCallScreen, family:
// IncomingCallScreen). Pure and unit-tested; the screens only act on the decision.
//
// What used to end calls by accident (root causes, see docs/GLASSES_FLOWS.md):
//   - the other side dropping for a moment (remoteCount 0) hung up at once;
//   - an Agora "failed" connection hung up at once, without trying again;
//   - long "reconnecting" was never given up on, nor retried.
// Now:
//   - other side gone   → "reconnecting" for REMOTE_GRACE_MS, then hang up (they left for good);
//   - Agora failed      → rejoin with the same call credentials (valid for the whole call),
//                         at most MAX_REJOINS times, after REJOIN_DELAYS_MS; then hang up;
//   - reconnecting      → after STUCK_RECONNECT_MS, treated like failed (rejoin).

export type NativeCallState = 'idle' | 'joining' | 'waiting' | 'connected' | 'reconnecting' | 'ended' | 'failed';

export type CallStatus = 'connecting' | 'connected' | 'reconnecting' | 'failed' | 'ended';

export type CallInput = {
  native: NativeCallState;
  remoteCount: number;
  // The call was answered (both sides were in the channel at least once).
  everConnected: boolean;
};

export type CallMemory = {
  remoteGoneSince: number | null; // other side left the channel (while we were connected)
  reconnectingSince: number | null;
  rejoins: number;
  rejoinAt: number | null; // a rejoin is scheduled for this time
};

export type CallDecision =
  | { kind: 'none' }
  | { kind: 'rejoin' } // leave + join again with the same credentials
  | { kind: 'hangup'; reason: 'familyLeft' | 'failed' };

export const REMOTE_GRACE_MS = 20_000;
export const STUCK_RECONNECT_MS = 30_000;
export const REJOIN_DELAYS_MS = [2_000, 5_000];
export const MAX_REJOINS = REJOIN_DELAYS_MS.length;

export const FRESH_CALL: CallMemory = { remoteGoneSince: null, reconnectingSince: null, rejoins: 0, rejoinAt: null };

export function callStatus(input: CallInput, mem: CallMemory): CallStatus {
  if (input.native === 'ended') return 'ended';
  if (mem.rejoinAt !== null || input.native === 'reconnecting') return 'reconnecting';
  if (input.native === 'failed') return mem.rejoins >= MAX_REJOINS ? 'failed' : 'reconnecting';
  if (input.everConnected && input.remoteCount === 0) return 'reconnecting';
  if (input.native === 'connected' && input.remoteCount > 0) return 'connected';
  return 'connecting';
}

export function stepCall(input: CallInput, mem: CallMemory, now: number): { mem: CallMemory; decision: CallDecision } {
  let m = { ...mem };

  // A rejoin is due.
  if (m.rejoinAt !== null) {
    if (now < m.rejoinAt) return { mem: m, decision: { kind: 'none' } };
    m = { ...m, rejoinAt: null, rejoins: m.rejoins + 1, reconnectingSince: null };
    return { mem: m, decision: { kind: 'rejoin' } };
  }

  // Connection failed, or stuck reconnecting: schedule a rejoin, or give up.
  if (input.native === 'reconnecting') m.reconnectingSince = m.reconnectingSince ?? now;
  else m.reconnectingSince = null;
  const stuck = m.reconnectingSince !== null && now - m.reconnectingSince >= STUCK_RECONNECT_MS;
  if (input.native === 'failed' || stuck) {
    if (m.rejoins >= MAX_REJOINS) return { mem: m, decision: { kind: 'hangup', reason: 'failed' } };
    m.rejoinAt = now + REJOIN_DELAYS_MS[m.rejoins];
    return { mem: m, decision: { kind: 'none' } };
  }

  // Back to normal: a later failure gets the full set of rejoins again.
  if (input.native === 'connected' && input.remoteCount > 0) m.rejoins = 0;

  // The other side left after the call was answered: wait for them to come back.
  if (input.everConnected && input.remoteCount === 0) {
    m.remoteGoneSince = m.remoteGoneSince ?? now;
    if (now - m.remoteGoneSince >= REMOTE_GRACE_MS) return { mem: m, decision: { kind: 'hangup', reason: 'familyLeft' } };
  } else {
    m.remoteGoneSince = null;
  }
  return { mem: m, decision: { kind: 'none' } };
}
