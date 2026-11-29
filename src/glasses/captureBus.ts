// What the capture button asks for, as app events. captureRouter.ts turns the raw glasses presses
// into these (captureButton.ts decides, debounced, by context); screens listen here. The on-screen
// "Start camera" button sends the same 'startVideo', so every flow also works without the button.
import type { CaptureAction } from './captureButton.ts';

export type CaptureEvent = Exclude<CaptureAction, 'none'>; // 'describe' | 'startVideo' | 'repeatPrompt'

type Listener = (e: CaptureEvent) => void;
const listeners = new Set<Listener>();

export function onCapture(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Returns whether anyone handled it (e.g. 'describe' needs the Awareness screen, step 6).
export function emitCapture(e: CaptureEvent): boolean {
  const all = [...listeners];
  for (const l of all) l(e);
  return all.length > 0;
}
