import React, { useEffect, useState } from 'react';
import { PermissionsAndroid, Platform, View, type ViewProps } from 'react-native';
import { requireNativeModule, requireNativeViewManager } from 'expo-modules-core';
import { EMPTY_STATE, type GlassesState } from '../../src/glasses/glassesState';
import { EMPTY_SNAPSHOT, type LinkSnapshot } from '../../src/glasses/linkMachine';

export type { GlassesState } from '../../src/glasses/glassesState';

export type MockAction =
  | 'enable'
  | 'disable'
  | 'pair'
  | 'unpair'
  | 'don'
  | 'doff'
  | 'fold'
  | 'unfold'
  | 'powerOn'
  | 'powerOff'
  | 'battery'
  | 'charging'
  | 'thermal'
  | 'cameraFeed' // simulated glasses stream the phone's back camera
  | 'capture'; // simulated capture button: 0 short, 1 hold, 2 double

// Android only for now; iOS lands in a later step.
const TapyGlasses = Platform.OS === 'android' ? requireNativeModule('TapyGlasses') : null;

export function getState(): GlassesState {
  return TapyGlasses ? TapyGlasses.getState() : EMPTY_STATE;
}

// DAT needs BLUETOOTH_CONNECT at runtime to find the glasses (Android 12+).
export async function ensureBluetoothPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const permission = PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT;
  if (await PermissionsAndroid.check(permission)) return true;
  return (await PermissionsAndroid.request(permission)) === PermissionsAndroid.RESULTS.GRANTED;
}

// Opens Meta AI so the user can approve Tapy. The outcome arrives through useGlassesState.
export async function startRegistration(): Promise<void> {
  await TapyGlasses?.startRegistration();
}

export async function startUnregistration(): Promise<void> {
  await TapyGlasses?.startUnregistration();
}

// Simulated glasses exist only in debug builds.
export function isMockAvailable(): boolean {
  return !!TapyGlasses && TapyGlasses.isMockAvailable();
}

// True while simulated glasses are paired, i.e. the phone camera stands in for real glasses.
export function isMockActive(): boolean {
  return !!TapyGlasses && !!TapyGlasses.isMockActive?.();
}

export async function mock(action: MockAction, value?: number): Promise<void> {
  await TapyGlasses?.mock(action, value ?? null);
}

export function useGlassesState(): GlassesState {
  const [state, setState] = useState<GlassesState>(getState);
  useEffect(() => {
    if (!TapyGlasses) return;
    const subscription = TapyGlasses.addListener('onStateChange', setState);
    // Catch anything that changed before the listener was attached.
    setState(getState());
    return () => subscription.remove();
  }, []);
  return state;
}

// --- Glasses link (DAT session, open whether the camera is on or off) ---
// Driven by src/glasses/linkManager.ts; screens use useGlassesLink() from there.

export function getLinkState(): LinkSnapshot {
  return TapyGlasses ? { ...EMPTY_SNAPSHOT, ...TapyGlasses.getLinkState() } : EMPTY_SNAPSHOT;
}

export async function linkOpen(): Promise<boolean> {
  return TapyGlasses ? !!(await TapyGlasses.linkOpen()) : false;
}

export async function linkClose(): Promise<void> {
  await TapyGlasses?.linkClose();
}

// Android foreground service that keeps the glasses connected while Tapy is in the background or
// closed (ongoing "Connected to your glasses" notification). Returns whether it is running.
export async function linkKeepAlive(on: boolean): Promise<boolean> {
  return TapyGlasses ? !!(await TapyGlasses.linkKeepAlive(on)) : false;
}

export function isLinkKeptAlive(): boolean {
  return !!TapyGlasses && !!TapyGlasses.isLinkKeptAlive();
}

export function addLinkListener(listener: (snap: LinkSnapshot) => void): { remove(): void } {
  return TapyGlasses
    ? TapyGlasses.addListener('onLinkChange', (s: Partial<LinkSnapshot>) => listener({ ...EMPTY_SNAPSHOT, ...s }))
    : { remove() {} };
}

// Where speech plays right now. 'bluetooth' = the glasses (or other Bluetooth audio) are the phone's
// audio output; 'phone' = the phone speaker.
export type AudioOutput = { route: 'bluetooth' | 'wired' | 'phone'; name: string | null };

// Push-to-talk: route the microphone through the glasses (Bluetooth SCO) while listening.
// Returns 'bluetooth' when the glasses mic is in use, 'phone' otherwise. Always turn it off after.
export async function setGlassesMic(on: boolean): Promise<'bluetooth' | 'phone'> {
  try {
    return TapyGlasses ? await TapyGlasses.useGlassesMic(on) : 'phone';
  } catch {
    return 'phone';
  }
}

export function getAudioOutput(): AudioOutput {
  try {
    return TapyGlasses ? TapyGlasses.getAudioOutput() : { route: 'phone', name: null };
  } catch {
    return { route: 'phone', name: null };
  }
}

// --- Capture button (DAT Inputs, experimental) ---

export type CapturePress = { press: 'SHORT_PRESS' | 'HOLD' | 'DOUBLE_PRESS'; at: number; deviceAt: number };
// state ACTIVE = presses arrive; errorCode PERMISSION_DENIED = Inputs not enabled for Tapy.
export type InputsState = { state: string; errorCode: string | null; error: string | null; presses: number };
const NO_INPUTS: InputsState = { state: 'INACTIVE', errorCode: null, error: null, presses: 0 };

export function addCaptureListener(listener: (p: CapturePress) => void): { remove(): void } {
  return TapyGlasses ? TapyGlasses.addListener('onCapturePress', listener) : { remove() {} };
}

export function getInputsState(): InputsState {
  try {
    return TapyGlasses ? { ...NO_INPUTS, ...TapyGlasses.getInputsState() } : NO_INPUTS;
  } catch {
    return NO_INPUTS;
  }
}

export function useInputsState(): InputsState {
  const [state, setState] = useState<InputsState>(getInputsState);
  useEffect(() => {
    if (!TapyGlasses) return;
    const sub = TapyGlasses.addListener('onInputsChange', (s: Partial<InputsState>) => setState({ ...NO_INPUTS, ...s }));
    setState(getInputsState());
    return () => sub.remove();
  }, []);
  return state;
}

// --- Glasses camera (Aman Awareness on the glasses) ---

export type GlassesCameraState = {
  session: string; // DAT DeviceSessionState name, e.g. STARTED / STOPPED
  stream: string; // DAT StreamState name, e.g. STREAMING / PAUSED / STOPPED
  error: string | null;
  framesReceived: number;
  attempts?: number; // DAT sessions opened since start (auto-reconnect)
  width: number | null;
  height: number | null;
  lastFrameAgeMs: number | null;
};

export type GlassesFrame = { jpegBase64: string; width: number; height: number; capturedAt: number };

const EMPTY_CAMERA: GlassesCameraState = {
  session: 'STOPPED',
  stream: 'STOPPED',
  error: null,
  framesReceived: 0,
  width: null,
  height: null,
  lastFrameAgeMs: null,
};

// 'granted' | 'denied'. Granted in the Meta AI app, separate from the phone's camera permission.
export async function checkCameraPermission(): Promise<'granted' | 'denied'> {
  return TapyGlasses ? TapyGlasses.checkCameraPermission() : 'denied';
}

// Opens Meta AI so the user can allow Tapy to use the glasses camera.
export async function requestCameraPermission(): Promise<'granted' | 'denied'> {
  return TapyGlasses ? TapyGlasses.requestCameraPermission() : 'denied';
}

// frameRate: 2, 7, 15, 24 or 30.
export async function startCamera(frameRate = 7): Promise<void> {
  await TapyGlasses?.startCamera(frameRate);
}

export async function stopCamera(): Promise<void> {
  await TapyGlasses?.stopCamera();
}

export function getCameraState(): GlassesCameraState {
  return TapyGlasses ? TapyGlasses.getCameraState() : EMPTY_CAMERA;
}

// Newest frame from the glasses as JPEG, or null if none arrived in the last maxAgeMs.
export async function getLatestFrame(quality = 60, maxAgeMs = 2000): Promise<GlassesFrame | null> {
  return TapyGlasses ? TapyGlasses.getLatestFrame(quality, maxAgeMs) : null;
}

// Sharper still photo from the glasses (faces pixelated), while the camera is streaming.
export type GlassesPhoto = { jpegBase64: string; width: number; height: number; ms: number } | { error: string };
export async function capturePhoto(maxSide = 1024, quality = 85): Promise<GlassesPhoto> {
  if (!TapyGlasses?.capturePhoto) return { error: 'not available' };
  return TapyGlasses.capturePhoto(maxSide, quality);
}

export function addCameraListener(listener: (state: GlassesCameraState) => void): { remove(): void } {
  return TapyGlasses ? TapyGlasses.addListener('onCameraChange', listener) : { remove() {} };
}

export function useGlassesCameraState(): GlassesCameraState {
  const [state, setState] = useState<GlassesCameraState>(getCameraState);
  useEffect(() => {
    const subscription = addCameraListener(setState);
    setState(getCameraState());
    return () => subscription.remove();
  }, []);
  return state;
}

// --- Glasses video call (Agora) ---

export type CallState = {
  state: 'idle' | 'joining' | 'waiting' | 'connected' | 'reconnecting' | 'ended' | 'failed';
  role: 'glasses' | 'viewer';
  error: string | null;
  muted: boolean;
  speaker: boolean;
  videoMuted: boolean;
  remoteCount: number;
  remoteVideoUid: number | null;
  framesSent: number;
  // Wearer side: the glasses camera is covered (or sends no video), so video is stopped; sound goes on.
  cameraBlocked: boolean;
  // Family side: the glasses stopped sending video (camera covered, or paused by the wearer).
  remoteVideoOff: boolean;
  // Family side: the glasses video is decoding (frames on screen), not just joined.
  remoteVideoLive?: boolean;
  // Last call events (native log, newest last), for diagnosing a failed call in test builds.
  events?: string[];
  // Last in-call message from the other phone, e.g. 'video:waiting' (see videoRequest.ts).
  remoteSignal?: string | null;
};

const EMPTY_CALL: CallState = {
  state: 'idle',
  role: 'viewer',
  error: null,
  muted: false,
  speaker: true,
  videoMuted: false,
  remoteCount: 0,
  remoteVideoUid: null,
  framesSent: 0,
  cameraBlocked: false,
  remoteVideoOff: false,
};

export type CallCredentials = { appId: string; token: string; channel: string; uid: number };

// asGlasses: true = send the glasses camera (blind user); false = watch and talk (family).
export async function callJoin(c: CallCredentials, asGlasses: boolean): Promise<CallState> {
  if (!TapyGlasses) throw new Error('Video calls work on Android only for now.');
  return TapyGlasses.callJoin(c.appId, c.token, c.channel, c.uid, asGlasses);
}

export async function callLeave(): Promise<void> {
  await TapyGlasses?.callLeave();
}

export async function callSetMuted(value: boolean): Promise<void> {
  await TapyGlasses?.callSetMuted(value);
}

export async function callSetVideoMuted(value: boolean): Promise<void> {
  await TapyGlasses?.callSetVideoMuted(value);
}

// Short in-call message to the other phone. Returns false when not in a call.
export async function callSendSignal(text: string): Promise<boolean> {
  return TapyGlasses ? !!(await TapyGlasses.callSendSignal(text)) : false;
}

export async function callSetSpeaker(value: boolean): Promise<void> {
  await TapyGlasses?.callSetSpeaker(value);
}

export function getCallState(): CallState {
  return TapyGlasses ? TapyGlasses.getCallState() : EMPTY_CALL;
}

export function useCallState(): CallState {
  const [state, setState] = useState<CallState>(getCallState);
  useEffect(() => {
    if (!TapyGlasses) return;
    const subscription = TapyGlasses.addListener('onCallChange', setState);
    setState(getCallState());
    return () => subscription.remove();
  }, []);
  return state;
}

export async function ensureMicrophonePermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

// The remote glasses video of the current call (family side).
const NativeCallVideoView: React.ComponentType<ViewProps> | null =
  Platform.OS === 'android' ? requireNativeViewManager('TapyGlasses') : null;

export function CallVideoView(props: ViewProps) {
  return NativeCallVideoView ? React.createElement(NativeCallVideoView, props) : React.createElement(View, props);
}

// --- English -> Arabic for scene captions (on-device, Android only) ---

const arabicCache = new Map<string, string>();

// Downloads the Arabic translation model once (~30 MB). False when unavailable.
export async function prepareArabic(): Promise<boolean> {
  if (!TapyGlasses?.prepareArabic) return false;
  try {
    return await TapyGlasses.prepareArabic();
  } catch {
    return false;
  }
}

// Null when translation is not available (no model yet, iOS, error).
export async function translateToArabic(text: string): Promise<string | null> {
  const hit = arabicCache.get(text);
  if (hit) return hit;
  if (!TapyGlasses?.translateToArabic) return null;
  try {
    const out: string = await TapyGlasses.translateToArabic(text);
    if (arabicCache.size > 200) arabicCache.clear();
    arabicCache.set(text, out);
    return out;
  } catch {
    return null;
  }
}

// --- Fast on-device object detection on the glasses frames (EfficientDet-Lite0) ---

export type DetectorResult = { seq: number; at: number; inferenceMs: number; outputs: number[][] };

// False when the model could not be loaded (the reason is in getDetectorError()).
export async function enableDetector(): Promise<boolean> {
  if (!TapyGlasses?.enableDetector) return false;
  try {
    return await TapyGlasses.enableDetector();
  } catch {
    return false;
  }
}

export function disableDetector(): void {
  TapyGlasses?.disableDetector?.();
}

export function getDetections(): DetectorResult | null {
  return TapyGlasses?.getDetections ? TapyGlasses.getDetections() : null;
}

// Phone camera mode: check one JPEG photo on the phone. Null if the detector is unavailable.
export async function detectJpeg(jpegBase64: string, capturedAt: number): Promise<DetectorResult | null> {
  if (!TapyGlasses?.detectJpeg) return null;
  try {
    return await TapyGlasses.detectJpeg(jpegBase64, capturedAt);
  } catch {
    return null;
  }
}
