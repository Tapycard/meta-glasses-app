// One honest description of the Meta glasses' state, shared by every glasses screen (hero, pill,
// connect flow). Pure and unit-tested; the screens only translate `key` into words.
//
// Facts we have (DAT): registration, link, worn, folded, battery, charging, thermal, update required.
// Facts we do NOT have, so never shown: case battery, signal strength, sync time, firmware progress.
// Connecting happens in the Meta AI app (Open Meta AI → approve Tapy → back here), never by scanning.
import type { GlassesSummary } from '../../glasses/glassesState';
import type { LinkView } from '../../glasses/linkMachine';

export type GlassesStateKey =
  | 'simulated' // test build: the phone camera stands in for glasses
  | 'connected'
  | 'connecting'
  | 'disconnecting'
  | 'not_nearby' // approved in Meta AI, but the glasses are off / far away
  | 'not_connected' // ready: tap Connect
  | 'no_meta_ai' // Meta AI app / glasses not set up on this phone
  | 'update' // glasses need an update (done in the Meta AI app)
  | 'error'; // the glasses service failed, or Meta AI reported an error

export type GlassesStatusView = {
  key: GlassesStateKey;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  live: boolean; // something is happening: breathe / pulse
  hero: 'connected' | 'waiting' | 'idle' | 'problem';
  action: 'connect' | 'connect_real' | 'install_meta_ai' | 'update' | 'retry' | 'refresh' | null;
  linkReason: string | null; // DAT session error behind 'error' / a drop (link.reason), for the hint
  step: number; // connect flow: 0 Open Meta AI · 1 Approve Tapy · 2 Glasses nearby · 3 Ready (4 = done)
  battery: number | null;
  charging: boolean;
  worn: boolean | null;
  warm: boolean;
  lowBattery: boolean;
};

export const CONNECT_STEPS = 4;
export const LOW_BATTERY = 20;

export function glassesStatusView(
  summary: GlassesSummary,
  // link: the glasses session (linkManager). Bluetooth being up is not enough to say "Connected":
  // the session must be open too.
  opts: { simulated?: boolean; registrationError?: string | null; link?: LinkView } = {},
): GlassesStatusView {
  const battery = summary.batteryPercent;
  const base = {
    battery,
    charging: summary.charging,
    worn: summary.worn,
    warm: summary.overheating,
    lowBattery: battery !== null && battery <= LOW_BATTERY && !summary.charging,
    linkReason: opts.link?.reason ?? null,
  };
  const v = (
    key: GlassesStateKey,
    tone: GlassesStatusView['tone'],
    hero: GlassesStatusView['hero'],
    action: GlassesStatusView['action'],
    step: number,
    live = false,
  ): GlassesStatusView => ({ key, tone, hero, action, step, live, ...base });

  if (opts.simulated) return v('simulated', 'warning', 'idle', 'connect_real', 0);
  if (summary.status === 'sdk_error') return v('error', 'danger', 'problem', null, 0);
  if (summary.needsUpdate) return v('update', 'warning', 'problem', 'update', 2);

  switch (summary.status) {
    case 'connected':
      if (opts.link && opts.link.status === 'error') return v('error', 'danger', 'problem', 'refresh', 3);
      if (opts.link && opts.link.status !== 'connected') return v('connecting', 'neutral', 'waiting', null, 3, true);
      return v('connected', base.lowBattery || base.warm ? 'warning' : 'success', 'connected', null, CONNECT_STEPS, true);
    case 'connecting':
      return v('connecting', 'neutral', 'waiting', null, 1, true);
    case 'disconnecting':
      return v('disconnecting', 'neutral', 'waiting', null, 1, true);
    case 'registered_no_glasses':
      return v('not_nearby', 'warning', 'idle', null, 2);
    case 'ready_to_connect':
      return opts.registrationError
        ? v('error', 'danger', 'problem', 'retry', 0)
        : v('not_connected', 'neutral', 'idle', 'connect', 0);
    case 'unavailable':
    default:
      return v('no_meta_ai', 'neutral', 'idle', 'install_meta_ai', 0);
  }
}

// What screen readers should hear when the state changes (or null when nothing worth saying changed).
export function announcement(prev: GlassesStatusView | null, next: GlassesStatusView): 'connected' | 'disconnected' | 'lowBattery' | null {
  if (!prev) return null;
  if (prev.key !== 'connected' && next.key === 'connected') return 'connected';
  if (prev.key === 'connected' && next.key !== 'connected') return 'disconnected';
  if (!prev.lowBattery && next.lowBattery) return 'lowBattery';
  return null;
}
