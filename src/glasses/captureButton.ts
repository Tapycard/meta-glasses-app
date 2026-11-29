// The glasses capture button as an explicit state machine. Pure and unit-tested; captureRouter.ts
// feeds it the button events from Meta's Inputs capability (SHORT_PRESS / HOLD / DOUBLE_PRESS, the
// glasses already tell short from hold) and the current context, and carries out the action.
//
// Context → what each press does:
//   idle             short = describe the surroundings (Awareness, step 6)   hold = nothing   double = nothing
//   callWaitingVideo short = say the prompt again                           hold = start the video
//   inCall           (sound only, video declined or not available)
//                    short = nothing                                        hold = start the video
//   inVideoCall      short = nothing                                        hold = nothing (on purpose: no
//                    accidental stop; the video is paused / the call ended with the big phone buttons)
//
// Noise: the same press type again within DEBOUNCE_MS is a duplicate; a short press right after a
// hold (AFTER_HOLD_MS) is the release of that hold, not a new press.

export type PressType = 'short' | 'hold' | 'double';
export type CaptureContext = 'idle' | 'callWaitingVideo' | 'inCall' | 'inVideoCall';
export type CaptureAction = 'describe' | 'startVideo' | 'repeatPrompt' | 'none';

export type ButtonMemory = { lastType: PressType | null; lastAt: number; lastHoldAt: number };

export const DEBOUNCE_MS = 800;
export const AFTER_HOLD_MS = 1500;
export const FRESH_BUTTON: ButtonMemory = { lastType: null, lastAt: -Infinity, lastHoldAt: -Infinity };

const TABLE: Record<CaptureContext, Record<PressType, CaptureAction>> = {
  idle: { short: 'describe', hold: 'none', double: 'none' },
  callWaitingVideo: { short: 'repeatPrompt', hold: 'startVideo', double: 'none' },
  inCall: { short: 'none', hold: 'startVideo', double: 'none' },
  inVideoCall: { short: 'none', hold: 'none', double: 'none' },
};

export function pressAction(
  mem: ButtonMemory,
  press: { type: PressType; at: number },
  context: CaptureContext,
): { mem: ButtonMemory; action: CaptureAction; ignored?: 'duplicate' | 'release' } {
  if (press.type === mem.lastType && press.at - mem.lastAt < DEBOUNCE_MS) {
    return { mem: { ...mem, lastAt: press.at }, action: 'none', ignored: 'duplicate' };
  }
  if (press.type === 'short' && press.at - mem.lastHoldAt < AFTER_HOLD_MS) {
    return { mem, action: 'none', ignored: 'release' };
  }
  const next: ButtonMemory = {
    lastType: press.type,
    lastAt: press.at,
    lastHoldAt: press.type === 'hold' ? press.at : mem.lastHoldAt,
  };
  return { mem: next, action: TABLE[context][press.type] };
}
