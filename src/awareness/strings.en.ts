// On-screen copy for the Awareness screen (English first; Arabic later per CLAUDE.md).
// Spoken lines will live in their own template file with the speech step.
import type { CameraErrorReason, EventType } from './types.ts';

export const AWARENESS_TEXT = {
  title: 'Aman Awareness',
  disclaimer: 'Prototype only. This is NOT a mobility aid.',
  start: 'Start',
  stop: 'Stop',
  startHint: 'Starts the camera and describes what is around you.',
  stopHint: 'Stops the camera. Nothing is sent while stopped.',
  describe: "What's in front of me?",
  describeHint: 'Shows the latest description of the scene.',
  statusOn: 'Awareness on',
  statusOff: 'Awareness off',
  statusNoConnection: 'No connection to the analysis service',
  cameraOff: 'Camera off',
  cameraOffHint: 'Press Start to begin',
  live: 'LIVE',
  mock: 'MOCK RESULTS',
  noAnalysisYet: 'No description yet. Keep the phone pointed ahead.',
  startFirst: 'Start awareness first.',
  sceneLabel: 'In front of you',
  back: 'Back',
} as const;

export const CAMERA_ERROR_TEXT: Record<CameraErrorReason, string> = {
  permission_denied: 'Camera permission denied',
  unavailable: 'Camera unavailable',
  capture_failed: 'Camera stopped responding',
  backgrounded: 'Paused because the app left the screen',
};

// Short on-screen labels for detections. Never identify people.
export const EVENT_LABEL: Record<Exclude<EventType, 'none'>, string> = {
  obstacle_ahead: 'Obstacle',
  stairs: 'Stairs',
  waving: 'Someone waving',
  person_approaching: 'Person approaching',
};

export const URGENT_EVENTS: ReadonlySet<EventType> = new Set(['obstacle_ahead', 'stairs']);

export const DIRECTION_LABEL = { left: 'on your left', ahead: 'ahead', right: 'on your right' } as const;
