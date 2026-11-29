// Plain-language reason why the glasses video is not showing, plus the one next step to take.
// Pure (no React Native), so it is unit-tested. Order = the order things must be fixed in.
import type { GlassesState } from './glassesState.ts';
import { pickActiveDevice } from './glassesState.ts';

export type CameraSnapshot = {
  session: string;
  stream: string;
  error: string | null;
  framesReceived: number;
};

export type VideoDiagnosis = { ok: boolean; step: string };

// DAT 1.0.x needs Meta AI app V290+ and glasses firmware V128+ (DAT version dependencies page).
export const MIN_META_AI_APP = 'V290';
export const MIN_GLASSES_FIRMWARE = 'V128';

export function diagnoseVideo(state: GlassesState, camera: CameraSnapshot, wantVideo: boolean): VideoDiagnosis {
  if (!state.initialized) return { ok: false, step: `Glasses toolkit did not start: ${state.error ?? 'unknown error'}. Restart the app.` };
  if (state.registration !== 'REGISTERED') {
    return { ok: false, step: 'Tap "Connect Meta glasses" and allow Tapy in the Meta AI app.' };
  }
  const device = pickActiveDevice(state.devices);
  if (!device) {
    return {
      ok: false,
      step: `No glasses visible to Tapy. In Meta AI: turn on Developer Mode (Settings > App Info, tap the version 5 times), update Meta AI to ${MIN_META_AI_APP}+ and the glasses to ${MIN_GLASSES_FIRMWARE}+, then reopen Tapy.`,
    };
  }
  if (device.compatibility === 'DEVICE_UPDATE_REQUIRED') {
    return { ok: false, step: `Update the glasses software in the Meta AI app (needs ${MIN_GLASSES_FIRMWARE} or newer).` };
  }
  if (device.compatibility === 'SDK_UPDATE_REQUIRED') {
    return { ok: false, step: 'These glasses need a newer Tapy app. Ask the Tapy team for an update.' };
  }
  if (device.link !== 'CONNECTED') return { ok: false, step: 'Glasses not connected. Turn them on, open the arms, and keep them near the phone.' };
  if (device.hinge === 'CLOSED') return { ok: false, step: 'Open the glasses arms. The camera is off while they are folded.' };
  if (device.don === 'DOFFED') return { ok: false, step: 'Put the glasses on. The camera only streams while they are worn.' };
  if (!wantVideo) return { ok: true, step: 'Glasses ready.' };
  if (camera.framesReceived > 0 && camera.stream === 'STREAMING') return { ok: true, step: 'Video is live.' };
  if (camera.stream === 'PAUSED') return { ok: false, step: 'Video paused on the glasses. Tap the side of the glasses once to resume.' };
  if (camera.error) return { ok: false, step: `${camera.error} If it keeps happening, turn the glasses off and on.` };
  if (camera.session === 'STARTED') return { ok: false, step: 'Starting the glasses camera…' };
  return { ok: false, step: 'Connecting to the glasses…' };
}
