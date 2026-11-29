// Testing without Meta glasses (QA test builds only): Meta's Mock Device Kit pairs simulated glasses
// whose camera is the phone's back camera. Everything after that is the real glasses path (same
// face blur, preview, analysis and video call), so the phone stands in for the glasses.
import { getState, isMockAvailable, mock, startRegistration } from '../../modules/tapy-glasses';
import { summarize } from '../glasses/glassesState';
import { ensureCameraPermission } from './PhoneCameraSource.ts';

export function glassesReady(): boolean {
  const status = summarize(getState()).status;
  return status === 'connected' || status === 'registered_no_glasses';
}

export function canSimulateGlasses(): boolean {
  return isMockAvailable();
}

export async function useSimulatedGlasses(): Promise<void> {
  if (!isMockAvailable()) throw new Error('Connect the Meta glasses first (Settings → Meta glasses).');
  if (!(await ensureCameraPermission())) throw new Error('Allow camera access: the phone camera stands in for the glasses.');
  await mock('enable');
  await mock('pair');
  await mock('cameraFeed');
  await startRegistration();
}

// Before a call or preview: real glasses if connected; otherwise, in test builds, the phone camera.
export async function ensureGlassesOrSimulate(): Promise<'glasses' | 'phone'> {
  if (glassesReady()) return 'glasses';
  await useSimulatedGlasses();
  return 'phone';
}
