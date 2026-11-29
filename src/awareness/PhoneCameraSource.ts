// Phone camera as the awareness camera (phone on a chest strap). The Awareness screen mounts a
// <CameraView> and hands its ref here with attach().
//
// Frames stay in memory: the photo is returned as an in-memory bitmap (pictureRef), resized,
// and JPEG-encoded. expo-image-manipulator always writes its JPEG to the app's private cache, so
// that one file is deleted immediately after its base64 is read.
import { PermissionsAndroid } from 'react-native';
import type { CameraView } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system';
import { analysisResize } from './frameSize.ts';
import type { CameraErrorReason, CameraSource, FrameAnalysis } from './types.ts';
import { detectJpeg, enableDetector } from '../../modules/tapy-glasses';
import { COCO_LABELS } from './onDevice/labels.ts';
import { detectionsToAnalysis, MIN_SCORE, parseDetections, type PersonHistory } from './onDevice/detections.ts';

export const FRAME_INTERVAL_MS = 1500; // CLAUDE.md: every 1.5-2 s (the server may ask for more)
const MIN_SERVER_INTERVAL_MS = 1000; // never faster than this, whatever the server says
const MAX_IN_FLIGHT = 3;
const JPEG_QUALITY = 0.6;
const LOCAL_GAP_MS = 50; // pause between fast-mode photos

type FrameListener = (jpegBase64: string, timestamp: number) => void | Promise<void>;
type ErrorListener = (reason: CameraErrorReason) => void;
type LocalListener = (analysis: FrameAnalysis, timestamp: number) => void;

export async function encodeFrame(camera: CameraView): Promise<string> {
  const picture = await camera.takePictureAsync({ pictureRef: true, shutterSound: false });
  try {
    const context = ImageManipulator.manipulate(picture);
    const resize = analysisResize(picture.width, picture.height);
    if (resize) context.resize(resize);
    const image = await context.renderAsync();
    try {
      const saved = await image.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG, base64: true });
      FileSystem.deleteAsync(saved.uri, { idempotent: true }).catch(() => {});
      if (!saved.base64) throw new Error('no base64');
      return saved.base64;
    } finally {
      image.release();
      context.release();
    }
  } finally {
    picture.release();
  }
}

// expo-camera's permission request never resolved on our dev build (no dialog shown), so the
// camera permission goes through React Native's PermissionsAndroid, which the glasses screen
// already uses successfully for Bluetooth.
export async function ensureCameraPermission(): Promise<boolean> {
  const permission = PermissionsAndroid.PERMISSIONS.CAMERA;
  if (await PermissionsAndroid.check(permission)) return true;
  return (await PermissionsAndroid.request(permission)) === PermissionsAndroid.RESULTS.GRANTED;
}

export class PhoneCameraSource implements CameraSource {
  private camera: CameraView | null = null;
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private frameListeners = new Set<FrameListener>();
  private errorListeners = new Set<ErrorListener>();
  private failuresInRow = 0;
  // Analyses still waiting for an answer. Up to maxInFlight run at once, so a 2 s round trip
  // doesn't hold the next picture back (the server says how many it accepts).
  private inFlight = new Set<Promise<unknown>>();
  private maxInFlight = 1;
  // Fast on-device layer: photos are taken back to back and each is checked on the phone
  // (obstacles, people); only one every intervalMs also goes to the cloud (stairs, scene).
  private localListeners = new Set<LocalListener>();
  private localReady = false;
  private lastCloudAt = 0;
  private personHistory: PersonHistory = [];
  lastInferenceMs: number | null = null;
  // Newest photo (kept in memory only, replaced by the next one) for "What's in front of me?".
  private newest: { jpeg: string; at: number } | null = null;

  constructor(private intervalMs = FRAME_INTERVAL_MS) {}

  // Spacing the server asks for (Azure Free tier 3100 ms, S1 ~1000 ms).
  setMinIntervalMs(ms: number) {
    this.intervalMs = Math.max(MIN_SERVER_INTERVAL_MS, ms);
  }

  setMaxInFlight(n: number) {
    this.maxInFlight = Math.max(1, Math.min(MAX_IN_FLIGHT, Math.floor(n) || 1));
  }

  attach(camera: CameraView | null) {
    this.camera = camera;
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
    if (!(await ensureCameraPermission())) return this.fail('permission_denied');
    this.running = true;
    this.failuresInRow = 0;
    this.lastCloudAt = 0;
    this.personHistory = [];
    this.localReady = this.localListeners.size > 0 && (await enableDetector());
    this.schedule(0);
  }

  stop() {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.inFlight.clear();
    this.newest = null;
    this.camera = null; // the screen unmounts the CameraView; a restart re-attaches on ready
  }

  // Called by the screen (camera mount error, app backgrounded).
  fail(reason: CameraErrorReason) {
    this.stop();
    for (const listener of this.errorListeners) listener(reason);
  }

  private schedule(delayMs: number) {
    if (!this.running) return;
    this.timer = setTimeout(() => void this.tick(), delayMs);
  }

  // One frame per interval. Each frame's listeners (the analysis request) run in the background;
  // when maxInFlight analyses are already running, the next capture waits for one to finish, so
  // frames never queue up behind a slow analysis.
  private async tick() {
    if (!this.camera) return this.schedule(250); // view not mounted yet
    if (this.localReady) return this.fastTick();
    while (this.inFlight.size >= this.maxInFlight) {
      await Promise.race(this.inFlight);
      if (!this.running) return;
    }
    if (!this.camera) return this.schedule(250);
    const started = Date.now();
    let frame: string;
    try {
      frame = await encodeFrame(this.camera);
      this.failuresInRow = 0;
    } catch (error) {
      console.warn('Awareness capture failed', error);
      // A single failed photo is retried; three in a row means the camera is gone.
      if (++this.failuresInRow >= 3) return this.fail('capture_failed');
      return this.schedule(this.intervalMs);
    }
    if (!this.running) return;
    const analysis: Promise<unknown> = Promise.allSettled(
      [...this.frameListeners].map((listener) => listener(frame, started)),
    ).finally(() => this.inFlight.delete(analysis));
    this.inFlight.add(analysis);
    this.schedule(Math.max(0, this.intervalMs - (Date.now() - started)));
  }

  // "What's in front of me?": the newest photo if it is under a second old, else a new one.
  async grabFrame(): Promise<string | null> {
    if (!this.running) return null;
    if (this.newest && Date.now() - this.newest.at < 1000) return this.newest.jpeg;
    if (!this.camera) return this.newest?.jpeg ?? null;
    try {
      return await encodeFrame(this.camera);
    } catch {
      return this.newest?.jpeg ?? null;
    }
  }

  // Fast mode: back-to-back photos, each checked on the phone; the cloud gets one per intervalMs.
  private async fastTick() {
    if (!this.camera) return this.schedule(250);
    const started = Date.now();
    let frame: string;
    try {
      frame = await encodeFrame(this.camera);
      this.failuresInRow = 0;
    } catch (error) {
      console.warn('Awareness capture failed', error);
      if (++this.failuresInRow >= 3) return this.fail('capture_failed');
      return this.schedule(500);
    }
    if (!this.running) return;
    this.newest = { jpeg: frame, at: started };
    if (started - this.lastCloudAt >= this.intervalMs && this.inFlight.size < this.maxInFlight) {
      this.lastCloudAt = started;
      const analysis: Promise<unknown> = Promise.allSettled(
        [...this.frameListeners].map((listener) => listener(frame, started)),
      ).finally(() => this.inFlight.delete(analysis));
      this.inFlight.add(analysis);
    }
    const r = await detectJpeg(frame, started);
    if (!this.running) return;
    if (r) {
      this.lastInferenceMs = r.inferenceMs;
      const { analysis, history } = detectionsToAnalysis(parseDetections(r.outputs, COCO_LABELS, MIN_SCORE), this.personHistory, started);
      this.personHistory = history;
      for (const listener of this.localListeners) listener(analysis, started);
    }
    this.schedule(LOCAL_GAP_MS);
  }
}
