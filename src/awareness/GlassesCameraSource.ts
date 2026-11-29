// Meta glasses camera as the awareness camera (CLAUDE.md: GlassesCameraSource, same interface as
// PhoneCameraSource). The native module keeps only the newest glasses frame in memory; this source
// asks for it once per analysis interval, so the existing AwarenessController, event rules,
// announcer and proxy work unchanged. Speech goes to the glasses when they are the phone's
// Bluetooth headset.
import {
  checkCameraPermission,
  disableDetector,
  enableDetector,
  getCameraState,
  getDetections,
  getLatestFrame,
  requestCameraPermission,
  startCamera,
  stopCamera,
} from '../../modules/tapy-glasses';
import { FRAME_INTERVAL_MS } from './PhoneCameraSource.ts';
import type { CameraErrorReason, CameraSource, FrameAnalysis } from './types.ts';
import { COCO_LABELS } from './onDevice/labels.ts';
import { detectionsToAnalysis, MIN_SCORE, parseDetections, type Detection, type PersonHistory } from './onDevice/detections.ts';

type FrameListener = (jpegBase64: string, timestamp: number) => void | Promise<void>;
type ErrorListener = (reason: CameraErrorReason) => void;
type LocalListener = (analysis: FrameAnalysis, timestamp: number, detections: Detection[]) => void;

const LOCAL_POLL_MS = 150; // on-device results are read this often

// DAT accepts 2, 7, 15, 24, 30. 15: a smooth live view and the on-device safety layer sees
// several frames a second (cloud analysis still ~1 a second). LOW quality keeps Bluetooth steady.
const GLASSES_FRAME_RATE = 15;
const JPEG_QUALITY = 60;
const MAX_FRAME_AGE_MS = 2500; // older than this = the stream has stalled
const STARTUP_GRACE_MS = 20_000; // connecting to the glasses and starting the stream takes a while
const MAX_MISSES_AFTER_START = 6; // ~6 intervals without a fresh frame = camera off
const MIN_SERVER_INTERVAL_MS = 1000;
const MAX_IN_FLIGHT = 3;

export class GlassesCameraSource implements CameraSource {
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private frameListeners = new Set<FrameListener>();
  private errorListeners = new Set<ErrorListener>();
  private inFlight = new Set<Promise<unknown>>();
  private maxInFlight = 1;
  private startedAt = 0;
  private gotFirstFrame = false;
  private misses = 0;
  private lastSentCapturedAt = 0;
  private localListeners = new Set<LocalListener>();
  private localTimer: ReturnType<typeof setInterval> | null = null;
  private localSeq = 0;
  private personHistory: PersonHistory = [];
  // Why the camera last failed, in plain words (shown under "Camera off"; never spoken).
  lastFailureDetail: string | null = null;
  // Last on-device inference time (ms), for the debug overlay.
  lastInferenceMs: number | null = null;

  constructor(private intervalMs = FRAME_INTERVAL_MS) {}

  setMinIntervalMs(ms: number) {
    this.intervalMs = Math.max(MIN_SERVER_INTERVAL_MS, ms);
  }

  setMaxInFlight(n: number) {
    this.maxInFlight = Math.max(1, Math.min(MAX_IN_FLIGHT, Math.floor(n) || 1));
  }

  onFrame(listener: FrameListener) {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }

  onLocalAnalysis(listener: LocalListener) {
    this.localListeners.add(listener);
    return () => this.localListeners.delete(listener);
  }

  onError(listener: ErrorListener) {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  async start() {
    if (this.running) return;
    this.lastFailureDetail = null;
    try {
      let permission = await checkCameraPermission();
      if (permission !== 'granted') permission = await requestCameraPermission();
      if (permission !== 'granted') return this.fail('permission_denied');
      await startCamera(GLASSES_FRAME_RATE);
    } catch (error) {
      console.warn('Glasses camera start failed', error);
      return this.fail('unavailable');
    }
    this.running = true;
    this.startedAt = Date.now();
    this.gotFirstFrame = false;
    this.misses = 0;
    this.lastSentCapturedAt = 0;
    this.schedule(500);
    void this.startLocal();
  }

  // Fast layer: the native detector runs on every glasses frame; read its newest result here.
  private async startLocal() {
    if (this.localListeners.size === 0 || !(await enableDetector()) || !this.running) return;
    this.localSeq = 0;
    this.personHistory = [];
    this.localTimer = setInterval(() => {
      const r = getDetections();
      if (!r || r.seq === this.localSeq) return;
      this.localSeq = r.seq;
      this.lastInferenceMs = r.inferenceMs;
      const detections = parseDetections(r.outputs, COCO_LABELS, MIN_SCORE);
      const { analysis, history } = detectionsToAnalysis(detections, this.personHistory, r.at);
      this.personHistory = history;
      for (const listener of this.localListeners) listener(analysis, r.at, detections);
    }, LOCAL_POLL_MS);
  }

  // "What's in front of me?": the newest glasses frame, right now.
  async grabFrame(): Promise<string | null> {
    if (!this.running) return null;
    try {
      return (await getLatestFrame(JPEG_QUALITY, MAX_FRAME_AGE_MS))?.jpegBase64 ?? null;
    } catch {
      return null;
    }
  }

  stop() {
    this.running = false;
    if (this.localTimer) clearInterval(this.localTimer);
    this.localTimer = null;
    disableDetector();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.inFlight.clear();
    stopCamera().catch(() => {});
  }

  fail(reason: CameraErrorReason) {
    this.lastFailureDetail = describeFailure(reason);
    this.stop();
    for (const listener of this.errorListeners) listener(reason);
  }

  private schedule(delayMs: number) {
    if (!this.running) return;
    this.timer = setTimeout(() => void this.tick(), delayMs);
  }

  private async tick() {
    while (this.inFlight.size >= this.maxInFlight) {
      await Promise.race(this.inFlight);
      if (!this.running) return;
    }
    const started = Date.now();
    let frame: Awaited<ReturnType<typeof getLatestFrame>> = null;
    try {
      frame = await getLatestFrame(JPEG_QUALITY, MAX_FRAME_AGE_MS);
    } catch (error) {
      console.warn('Glasses frame failed', error);
    }
    if (!this.running) return;

    // No fresh frame (still connecting, paused by a tap on the glasses, or disconnected), or the
    // same frame as last time.
    if (!frame || frame.capturedAt === this.lastSentCapturedAt) {
      this.misses += 1;
      const waitingForFirst = !this.gotFirstFrame && Date.now() - this.startedAt < STARTUP_GRACE_MS;
      if (!waitingForFirst && this.misses >= MAX_MISSES_AFTER_START) return this.fail('unavailable');
      return this.schedule(Math.min(this.intervalMs, 1000));
    }
    this.gotFirstFrame = true;
    this.misses = 0;
    this.lastSentCapturedAt = frame.capturedAt;

    const jpeg = frame.jpegBase64;
    const capturedAt = frame.capturedAt;
    const analysis: Promise<unknown> = Promise.allSettled(
      [...this.frameListeners].map((listener) => listener(jpeg, capturedAt)),
    ).finally(() => this.inFlight.delete(analysis));
    this.inFlight.add(analysis);
    this.schedule(Math.max(0, this.intervalMs - (Date.now() - started)));
  }
}

// The real reason from the glasses SDK (read before stop() resets the session state).
function describeFailure(reason: CameraErrorReason): string {
  if (reason === 'permission_denied') return 'The glasses camera is not allowed in Meta AI. Tap Start awareness and choose Allow in Meta AI.';
  let state;
  try {
    state = getCameraState();
  } catch {
    return 'No video from the glasses.';
  }
  const why = state.error ?? (state.framesReceived > 0 ? 'The glasses stopped sending video.' : 'No video arrived from the glasses.');
  return `${why} (session ${state.session}, stream ${state.stream}, frames ${state.framesReceived}, tries ${state.attempts ?? 0})`;
}
