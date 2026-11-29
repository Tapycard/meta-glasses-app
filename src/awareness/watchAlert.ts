// Real watch alert for urgent warnings (opt-in): sends the existing Tapy "Find watch" command
// (POST /api/command/find, already used by the Functions tab), which makes the watch ring and/or
// vibrate. It goes phone -> Tapy server -> watch over mobile data, so it can take a few seconds;
// the phone's own vibration and speech stay the instant warning. Rate-limited so the watch is not
// spammed. No backend change.
import Toast from 'react-native-toast-message';
// @ts-ignore - plain JS module
import { sendFindDeviceCommand } from '../../services/api';
import { watches } from '../glasses/glassesAlerts';

const MIN_GAP_MS = 30_000;
let lastSentAt = 0;

export async function sendWatchAlert(): Promise<void> {
  const now = Date.now();
  if (now - lastSentAt < MIN_GAP_MS) return;
  lastSentAt = now;
  try {
    const watch = (await watches())[0];
    if (!watch) throw new Error('No Tapy watch on this account');
    await sendFindDeviceCommand(watch.id);
    Toast.show({ type: 'info', text1: 'Watch alert sent', text2: `"Find watch" sent to ${watch.name}. It may take a few seconds.`, visibilityTime: 2500 });
  } catch (error: any) {
    Toast.show({ type: 'error', text1: 'Watch alert not sent', text2: error?.message ?? String(error), visibilityTime: 2500 });
  }
}
