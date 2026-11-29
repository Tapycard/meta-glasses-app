// Glasses capture-button presses → app actions. Native (GlassesInputs.kt) sends every press with the
// glasses' own SHORT_PRESS / HOLD / DOUBLE_PRESS; captureButton.ts (pure, tested) decides what it
// means in the current context and filters noise; this file wires the two together.
//
// Context is set by whichever screen owns the button right now (the call screen while a family call
// waits for video / runs); everywhere else it is 'idle' (short press = describe the surroundings).
import { addCaptureListener, type CapturePress } from '../../modules/tapy-glasses';
import { FRESH_BUTTON, pressAction, type ButtonMemory, type CaptureContext, type PressType } from './captureButton.ts';
import { emitCapture } from './captureBus.ts';
import { diag } from './diag.ts';

const TYPE: Record<CapturePress['press'], PressType> = { SHORT_PRESS: 'short', HOLD: 'hold', DOUBLE_PRESS: 'double' };

let context: CaptureContext = 'idle';
let mem: ButtonMemory = FRESH_BUTTON;
let started = false;

// A screen takes the button: returns a function that gives it back ('idle').
export function setCaptureContext(next: CaptureContext): () => void {
  context = next;
  return () => {
    if (context === next) context = 'idle';
  };
}

export function captureContext(): CaptureContext {
  return context;
}

// Mounted once at the app root (GlassesLinkKeeper).
export function startCaptureRouter(): () => void {
  if (started) return () => {};
  started = true;
  const sub = addCaptureListener((p) => {
    const type = TYPE[p.press];
    if (!type) return;
    const r = pressAction(mem, { type, at: p.at }, context);
    mem = r.mem;
    diag('[capture]', p.press, 'in', context, '→', r.ignored ? `ignored (${r.ignored})` : r.action);
    if (r.action !== 'none') emitCapture(r.action);
  });
  return () => {
    sub.remove();
    started = false;
  };
}
