// Glasses video calls: checks every few seconds for a call on any watch this account shares.
// - Family phone: calls from the wearer ring (incoming-call screen, Accept / Decline). Foreground only.
// - Wearer's phone (set up on the Glasses tab): calls from family are answered automatically
//   (GlassesCallScreen with `answer`). Also while Tapy is in the background: the keep-connected
//   service keeps Tapy running, so the wearer's phone no longer has to be on the screen.
//
// Root cause of "the call never reaches the wearer" (25 Nov): this check ran ONLY while Tapy was
// on the screen, and every error (not signed in, no watch on this account, offline) was swallowed.
// Now each check is logged ([call] watch …) and its result is shown on the wearer's Glasses tab
// ("Ready for family calls" or the exact problem).
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { PROXY_URL } from '../visionClient.ts';
import { declinedCallIds, ownCallIds, type IncomingCall } from './callClient.ts';
import { incomingCallsFor } from './callClient.ts';
import { getSettings, loadSettings } from '../amanSettings.ts';
import { watches } from '../../glasses/glassesAlerts';
import { diag } from '../../glasses/diag.ts';

const POLL_MS = 3000;
const CALL_SCREENS = new Set(['IncomingCallScreen', 'GlassesCallScreen']);

// Last check, for the "Ready for family calls" line on the wearer's Glasses tab.
export type CallWatchStatus = { at: number; ok: boolean; wearer: boolean; watchCount: number; error: string | null };
let status: CallWatchStatus = { at: 0, ok: false, wearer: false, watchCount: 0, error: null };
const listeners = new Set<(s: CallWatchStatus) => void>();
function setStatus(next: CallWatchStatus) {
  const changed = next.ok !== status.ok || next.error !== status.error || next.watchCount !== status.watchCount || next.wearer !== status.wearer;
  status = next;
  if (changed) diag('[call] watch', next.ok ? `ok: ${next.watchCount} watch(es), ${next.wearer ? 'wearer phone' : 'family phone'}` : `problem: ${next.error}`);
  listeners.forEach((l) => l(status));
}
export function useCallWatchStatus(): CallWatchStatus {
  const [s, setS] = useState(status);
  useEffect(() => {
    listeners.add(setS);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s;
}

export function IncomingCallWatcher({ navigationRef }: { navigationRef: NavigationContainerRefWithCurrent<any> }) {
  const shown = useRef(new Set<string>());

  useEffect(() => {
    if (Platform.OS !== 'android' || /localhost|127\.0\.0\.1/.test(PROXY_URL)) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const check = async () => {
      timer = null;
      if (stopped) return;
      await loadSettings().catch(() => {});
      // Wearer's phone: the switch on the Glasses tab. Not guessed from the glasses being connected:
      // a caregiver can wear Meta glasses too (spoken alerts).
      const wearer = getSettings().wearerPhone;
      const active = AppState.currentState === 'active';
      // Family phones ring only while Tapy is open; the wearer's phone answers in the background too.
      if ((active || wearer) && navigationRef.isReady()) {
        try {
          const route = navigationRef.getCurrentRoute()?.name ?? '';
          if (!CALL_SCREENS.has(route)) {
            const ids = (await watches()).map((w) => w.id);
            if (ids.length === 0) {
              setStatus({ at: Date.now(), ok: false, wearer, watchCount: 0, error: 'No Tapy watch on this account. Sign in with the account that has the watch.' });
            } else {
              const calls: IncomingCall[] = await incomingCallsFor(ids);
              setStatus({ at: Date.now(), ok: true, wearer, watchCount: ids.length, error: null });
              const call = calls.find(
                (c) =>
                  c.state === 'ringing' &&
                  (c.to ?? 'family') === (wearer ? 'wearer' : 'family') &&
                  !ownCallIds.has(c.callId) &&
                  !declinedCallIds.has(c.callId) &&
                  !shown.current.has(c.callId),
              );
              if (calls.length > 0 && !call) {
                diag('[call] watch: calls seen but not for this phone', JSON.stringify(calls.map((c) => ({ to: c.to, state: c.state, own: ownCallIds.has(c.callId) }))), 'wearer:', wearer);
              }
              if (call && !stopped) {
                shown.current.add(call.callId);
                diag('[call] incoming', call.callId, 'to', call.to, wearer ? '→ auto-answer' : '→ ring', active ? '' : '(app in background)');
                if (wearer) navigationRef.navigate('GlassesCallScreen', { answer: call });
                else navigationRef.navigate('IncomingCallScreen', { call });
              }
            }
          }
        } catch (error: any) {
          const message = String(error?.message ?? error);
          setStatus({ at: Date.now(), ok: false, wearer, watchCount: status.watchCount, error: /network|abort|fetch/i.test(message) ? 'No internet connection.' : message });
        }
      }
      if (!stopped) timer = setTimeout(check, POLL_MS);
    };

    timer = setTimeout(check, 1500);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && !stopped) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(check, 300);
      }
    });
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [navigationRef]);

  return null;
}
