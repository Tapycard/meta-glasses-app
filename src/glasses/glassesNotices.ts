// Spoken glasses notices: "Glasses disconnected. Reconnecting." / "Glasses connected." /
// "Glasses battery low, 15 percent." Pure and unit-tested; linkManager.ts speaks them through the
// voice queue (system priority), only on the wearer's phone or with Glasses Mode on.
//
// - Short blips are not announced: "disconnected" only after DOWN_GRACE_MS without a connection,
//   and "connected" only after a "disconnected" was said.
// - Low battery once per discharge (again only after it was charged / rose above LOW_RESET).
import type { LinkStatus } from './linkMachine.ts';

export const DOWN_GRACE_MS = 10_000;
export const LOW_BATTERY = 20;
export const LOW_RESET = 25;

export type NoticeInput = { link: LinkStatus; battery: number | null; charging: boolean };
export type NoticeState = {
  wasConnected: boolean; // the glasses were connected at some point (no "disconnected" before that)
  downSince: number | null;
  saidDown: boolean;
  saidLowBattery: boolean;
};
export type Notice = { kind: 'disconnected' } | { kind: 'reconnected' } | { kind: 'lowBattery'; percent: number };

export const INITIAL_NOTICES: NoticeState = { wasConnected: false, downSince: null, saidDown: false, saidLowBattery: false };

export function nextNotices(state: NoticeState, input: NoticeInput, now: number): { state: NoticeState; notices: Notice[] } {
  const notices: Notice[] = [];
  let s = { ...state };

  if (input.link === 'connected') {
    if (s.saidDown) notices.push({ kind: 'reconnected' });
    s = { ...s, wasConnected: true, downSince: null, saidDown: false };
  } else if (s.wasConnected) {
    const since = s.downSince ?? now;
    s.downSince = since;
    if (!s.saidDown && now - since >= DOWN_GRACE_MS) {
      notices.push({ kind: 'disconnected' });
      s.saidDown = true;
    }
  }

  const b = input.battery;
  if (input.link === 'connected' && b !== null) {
    if (input.charging || b > LOW_RESET) s.saidLowBattery = false;
    else if (!s.saidLowBattery && b <= LOW_BATTERY) {
      notices.push({ kind: 'lowBattery', percent: b });
      s.saidLowBattery = true;
    }
  }
  return { state: s, notices };
}
