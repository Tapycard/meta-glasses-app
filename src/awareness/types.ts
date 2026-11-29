export type EventType = 'waving' | 'person_approaching' | 'obstacle_ahead' | 'stairs' | 'none';
export type Direction = 'left' | 'ahead' | 'right';
export type Distance = 'near' | 'far';

export type FrameEvent = {
  type: EventType;
  direction: Direction;
  distance: Distance;
  confidence: number; // 0..1
};

export type FrameAnalysis = {
  events: FrameEvent[];
  scene: string; // at most 12 words
};

// Swappable camera: phone camera now, Meta glasses (DAT camera stream) later.
export type CameraErrorReason = 'permission_denied' | 'unavailable' | 'capture_failed' | 'backgrounded';

export interface CameraSource {
  start(): Promise<void>;
  stop(): void;
  onFrame(listener: (jpegBase64: string, timestamp: number) => void): () => void;
  onError(listener: (reason: CameraErrorReason) => void): () => void;
  // The analysis service may need frames spaced further apart (e.g. Azure Free tier: 20/min).
  setMinIntervalMs?(ms: number): void;
  // How many frames the analysis service accepts at the same time (default 1).
  setMaxInFlight?(n: number): void;
  // Optional fast on-device analysis (obstacles and people, several times a second, no network).
  // detections: the on-device detector's named objects (safety layer); absent for sources without it.
  onLocalAnalysis?(listener: (analysis: FrameAnalysis, timestamp: number, detections?: import('./onDevice/detections.ts').Detection[]) => void): () => void;
  // Newest camera frame (JPEG base64) for an on-request description, or null.
  grabFrame?(): Promise<string | null>;
}
