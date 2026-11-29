// Interprets the raw DAT state reported by the native module (modules/tapy-glasses).
// Pure functions only, so it can be unit-tested without a device.

export type RegistrationState =
  | 'UNAVAILABLE'
  | 'AVAILABLE'
  | 'REGISTERING'
  | 'REGISTERED'
  | 'UNREGISTERING';

export type GlassesDevice = {
  id: string;
  name: string;
  type: string;
  link: 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED';
  compatibility: 'UNDEFINED' | 'COMPATIBLE' | 'DEVICE_UPDATE_REQUIRED' | 'SDK_UPDATE_REQUIRED';
  don: 'UNKNOWN' | 'DOFFED' | 'DONNED';
  hinge: 'UNKNOWN' | 'CLOSED' | 'OPEN';
  // 0-100; DAT reports 0 when the level is unknown.
  battery: number;
  charging: 'UNKNOWN' | 'CHARGING' | 'NOT_CHARGING';
  thermal: string;
};

export type GlassesState = {
  initialized: boolean;
  devMode: boolean;
  error: string | null;
  registration: RegistrationState;
  registrationError: string | null;
  devices: GlassesDevice[];
};

export type ConnectionStatus =
  | 'sdk_error' // DAT failed to initialize
  | 'unavailable' // no Meta AI app / no glasses to register with
  | 'ready_to_connect' // can start registration
  | 'connecting'
  | 'disconnecting'
  | 'registered_no_glasses' // registered, but glasses not connected right now
  | 'connected';

export type GlassesSummary = {
  status: ConnectionStatus;
  device: GlassesDevice | null;
  worn: boolean | null;
  folded: boolean | null;
  batteryPercent: number | null;
  charging: boolean;
  overheating: boolean;
  needsUpdate: boolean;
};

export const EMPTY_STATE: GlassesState = {
  initialized: false,
  devMode: false,
  error: null,
  registration: 'UNAVAILABLE',
  registrationError: null,
  devices: [],
};

const HOT_LEVELS = new Set(['SEVERE', 'CRITICAL', 'EMERGENCY', 'SHUTDOWN']);
const LINK_RANK = { CONNECTED: 0, CONNECTING: 1, DISCONNECTED: 2 } as const;

// The device we talk about: a connected one if any, else connecting, else the first known.
export function pickActiveDevice(devices: GlassesDevice[]): GlassesDevice | null {
  if (devices.length === 0) return null;
  return [...devices].sort((a, b) => LINK_RANK[a.link] - LINK_RANK[b.link])[0];
}

function statusOf(state: GlassesState, device: GlassesDevice | null): ConnectionStatus {
  if (!state.initialized) return 'sdk_error';
  switch (state.registration) {
    case 'REGISTERING':
      return 'connecting';
    case 'UNREGISTERING':
      return 'disconnecting';
    case 'REGISTERED':
      return device?.link === 'CONNECTED' ? 'connected' : 'registered_no_glasses';
    case 'AVAILABLE':
      return 'ready_to_connect';
    default:
      return 'unavailable';
  }
}

export function summarize(state: GlassesState): GlassesSummary {
  const device = pickActiveDevice(state.devices);
  return {
    status: statusOf(state, device),
    device,
    worn: device?.don === 'DONNED' ? true : device?.don === 'DOFFED' ? false : null,
    folded: device?.hinge === 'CLOSED' ? true : device?.hinge === 'OPEN' ? false : null,
    batteryPercent: device && device.battery > 0 ? device.battery : null,
    charging: device?.charging === 'CHARGING',
    overheating: device ? HOT_LEVELS.has(device.thermal) : false,
    needsUpdate:
      device?.compatibility === 'DEVICE_UPDATE_REQUIRED' ||
      device?.compatibility === 'SDK_UPDATE_REQUIRED',
  };
}

// CLAUDE.md: speak only if Glasses Mode is on AND the glasses are worn; otherwise use phone push.
export function canSpeakOnGlasses(glassesModeOn: boolean, summary: GlassesSummary): boolean {
  return glassesModeOn && summary.status === 'connected' && summary.worn === true;
}
