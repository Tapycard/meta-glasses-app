// Video call from the Meta glasses — the BLIND user's side. The family members who share the Tapy
// watch get the call in their Tapy app and see what the glasses see; both sides talk.
//
// Built to be used without looking:
//  - every change is spoken (TalkBack's voice when it is on, otherwise text-to-speech),
//  - a few very large buttons that fill the screen; End call is the biggest, on the bottom edge,
//  - vibration patterns: short pulses while ringing, double buzz = connected, long buzz = ended,
//  - tap the top area to hear the status again,
//  - the screen closes by itself after the call ends.
// High-contrast, very large text for low vision. A preview of the glasses view (faces blurred, the
// same picture the family gets) is shown for low-vision users and anyone helping; it is hidden
// from TalkBack so it never gets in the way.
//
// Video: the glasses camera, frame by frame, straight from the native module into Agora.
// Sound: the glasses when they are the phone's Bluetooth headset, or the phone.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Pressable, StatusBar, StyleSheet, Text, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { voice } from '../../glasses/voiceOut.ts';
import {
  callJoin,
  callLeave,
  callSetMuted,
  callSetSpeaker,
  callSendSignal,
  callSetVideoMuted,
  checkCameraPermission,
  getCameraState,
  getLatestFrame,
  ensureBluetoothPermission,
  ensureMicrophonePermission,
  requestCameraPermission,
  startCamera,
  stopCamera,
  useCallState,
} from '../../../modules/tapy-glasses';
import { watches, type Watch } from '../../glasses/glassesAlerts';
import { getSettings, useAmanSettings } from '../amanSettings.ts';
import { callStatus, endCall, joinCall, startCall, type CallInfo, type IncomingCall } from './callClient.ts';
import { FRESH_CALL, callStatus as callWord, stepCall, type CallStatus, type NativeCallState } from './callMachine.ts';
import { C } from './callUi.tsx';
import { SmoothFrame } from '../../design/glasses/SmoothFrame.tsx';
import { LinearGradient } from 'expo-linear-gradient';
import { IS_TEST_BUILD } from '../../../components/TestBuildBanner';
import { ink, status } from '../../design/palette.ts';
import { canSimulateGlasses, ensureGlassesOrSimulate, glassesReady } from '../simulatedGlasses.ts';
import { onCapture } from '../../glasses/captureBus.ts';
import { setCaptureContext } from '../../glasses/captureRouter.ts';
import { VIDEO_IDLE, videoAnswered, videoFailed, videoHold, videoStarted, videoTick, wantsHold, type VideoEffects, type VideoSay, type VideoState } from './videoRequest.ts';
import { diag } from '../../glasses/diag.ts';

const KEEP_AWAKE_TAG = 'aman-glasses-call';
const RING_TIMEOUT_MS = 45_000;
const CLOSE_AFTER_END_MS = 4000;
// ~3 pictures a second during a call: the wearer is blind (the preview is for people around),
// and every picture costs CPU (JPEG + face blur) that the call's video encoder needs.
const PREVIEW_EVERY_MS = 300;

// Vibration patterns (ms): felt, not seen.
const BUZZ_CONNECTED = [0, 120, 120, 120];
const BUZZ_ENDED = [0, 600];
const BUZZ_RING_PULSE = [0, 70];
const BUZZ_AUTO_ANSWER = [0, 300, 200, 300, 200, 300];

// Spoken lines. Arabic (Gulf) still needs a native review, like the other Arabic lines.
const LINES = {
  en: {
    calling: 'Calling your family.',
    answering: 'Family video call. Answering now. They will see your glasses view.',
    connected: 'Connected. Your family can see your glasses view.',
    noAnswer: 'No answer. Call ended.',
    ended: 'Call ended.',
    familyLeft: 'Your family left the call.',
    cancelled: 'Call cancelled.',
    failed: 'The call did not connect.',
    muted: 'Microphone off.',
    unmuted: 'Microphone on.',
    soundGlasses: 'Sound in the glasses.',
    soundSpeaker: 'Sound on the phone speaker.',
    cameraOff: 'Camera paused. Your family cannot see you.',
    cameraOn: 'Camera on. Your family can see your view.',
    cameraCovered: 'Camera covered. Video stopped. Your family can still hear you.',
    cameraBack: 'Camera back. Your family can see your view again.',
    pick: 'Choose who to call.',
    minutes: (m: number) => (m < 1 ? 'less than a minute' : m === 1 ? '1 minute' : `${m} minutes`),
    statusRinging: 'Calling your family. Waiting for an answer.',
    statusConnected: (d: string, n: number) =>
      `Connected with ${n > 1 ? `${n} family members` : 'your family'} for ${d}. They can see your glasses view.`,
    statusStarting: 'Starting the call.',
    reconnecting: 'Connection lost. Reconnecting. Stay where you are.',
    reconnected: 'Connected again.',
    cameraUnavailable: 'Camera not available. Your family can still hear you.',
    statusReconnecting: 'Reconnecting the call.',
    videoPrompt: 'Family is calling. Hold the capture button to start the camera for the video call.',
    videoPromptAgain: 'Hold the capture button to start the camera. You can also just talk.',
    videoGaveUp: 'Video not started. You can keep talking. Hold the capture button any time to start it.',
    videoStarting: 'Starting the camera.',
    videoDenied: 'The camera could not start. Your family can still hear you.',
    videoUnavailable: 'Family is calling. Glasses not connected, so no video. You can talk.',
    connectedAudio: 'Connected. Your family can hear you.',
    statusAudio: 'Talking with your family. Hold the capture button to start video.',
  },
  ar: {
    calling: 'جاري الاتصال بعائلتك.',
    answering: 'مكالمة فيديو من العائلة. جاري الرد. بيشوفون اللي تشوفه النظارة.',
    connected: 'تم الاتصال. عائلتك تشوف اللي تشوفه النظارة.',
    noAnswer: 'ما في رد. انتهت المكالمة.',
    ended: 'انتهت المكالمة.',
    familyLeft: 'عائلتك طلعت من المكالمة.',
    cancelled: 'تم إلغاء المكالمة.',
    failed: 'ما قدرنا نوصل المكالمة.',
    muted: 'المايك مسكّر.',
    unmuted: 'المايك شغّال.',
    soundGlasses: 'الصوت في النظارة.',
    soundSpeaker: 'الصوت على سماعة التلفون.',
    cameraOff: 'الكاميرا موقّفة. عائلتك ما تشوفك.',
    cameraOn: 'الكاميرا شغّالة. عائلتك تشوف اللي قدامك.',
    cameraCovered: 'الكاميرا مغطّاة. وقف الفيديو. عائلتك بعدها تسمعك.',
    cameraBack: 'رجعت الكاميرا. عائلتك تشوف اللي قدامك.',
    pick: 'اختر من تبي تتصل فيه.',
    minutes: (m: number) => (m < 1 ? 'أقل من دقيقة' : m === 1 ? 'دقيقة' : m === 2 ? 'دقيقتين' : `${m} دقائق`),
    statusRinging: 'جاري الاتصال بعائلتك. ننتظر الرد.',
    statusConnected: (d: string, _n: number) => `متصل مع عائلتك من ${d}. يشوفون اللي تشوفه النظارة.`,
    statusStarting: 'جاري بدء المكالمة.',
    reconnecting: 'انقطع الاتصال. جاري إعادة الاتصال. خلك مكانك.',
    reconnected: 'رجع الاتصال.',
    cameraUnavailable: 'الكاميرا مب متوفرة. عائلتك بعدها تسمعك.',
    statusReconnecting: 'جاري إعادة الاتصال.',
    videoPrompt: 'العائلة تتصل. اضغط مطوّل على زر التصوير عشان تشغّل الكاميرا لمكالمة الفيديو.',
    videoPromptAgain: 'اضغط مطوّل على زر التصوير عشان تشغّل الكاميرا. أو كمّل كلام بس.',
    videoGaveUp: 'ما تشغّل الفيديو. تقدر تكمّل كلام. اضغط مطوّل على زر التصوير متى ما تبي.',
    videoStarting: 'جاري تشغيل الكاميرا.',
    videoDenied: 'الكاميرا ما اشتغلت. عائلتك بعدها تسمعك.',
    videoUnavailable: 'العائلة تتصل. النظارة مب متصلة، فما في فيديو. تقدر تتكلم.',
    connectedAudio: 'تم الاتصال. عائلتك تسمعك.',
    statusAudio: 'تتكلم مع عائلتك. اضغط مطوّل على زر التصوير عشان تشغّل الفيديو.',
  },
};

type Phase = 'pick' | 'starting' | 'ringing' | 'in_call' | 'ended';
type Lines = (typeof LINES)['en'];

export function GlassesCallScreen({ navigation, route }: any) {
  const insets = useSafeAreaInsets();
  // Spoken: English, Arabic, or both (English then Arabic). Screen text uses the first language.
  const { speech } = useAmanSettings();
  const langs: Array<'en' | 'ar'> = speech === 'both' ? ['en', 'ar'] : [speech];
  const lang = langs[0];
  const L = LINES[lang];
  // Auto-answer: a family member called this (wearer's) phone; answer without any tap.
  const answer: IncomingCall | null = route?.params?.answer ?? null;
  // The glasses camera was already on (Aman Awareness): share it, and leave it on afterwards.
  const cameraWasOn = useRef(false);
  // Credentials of this call (valid for the whole call): used to rejoin after a failure.
  const infoRef = useRef<CallInfo | null>(null);
  // Family call (answer flow): sound first, the camera only after the wearer holds the capture button.
  const videoRef = useRef<VideoState>(VIDEO_IDLE);
  const [videoPhase, setVideoPhase] = useState<VideoState['phase']>('idle');
  const lastSignal = useRef<string | null>(null);

  // Demo (test builds): no server, no glasses.
  const demo = route?.params?.demo === true;
  const realCall = useCallState();
  const [demoCall, setDemoCall] = useState({ muted: false, speaker: false, videoMuted: false, remoteCount: 0, cameraBlocked: false });
  const call = demo ? { ...realCall, ...demoCall, state: 'connected' as const, error: null } : realCall;

  const [phase, setPhase] = useState<Phase>('pick');
  const [message, setMessage] = useState<string | null>(null);
  const [watchList, setWatchList] = useState<Watch[]>([]);
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const callIdRef = useRef<string | null>(null);
  const active = useRef(false);
  const [preview, setPreview] = useState<string | null>(null);

  // One voice only: TalkBack's when it is on, otherwise text-to-speech (voiceOut decides).
  // pick: a line from LINES (spoken in every chosen language), or plain text (spoken as is).
  const say = useCallback(
    (pick: ((l: Lines) => string) | string) => {
      const lines = typeof pick === 'string' ? [{ lang, text: pick }] : langs.map((l) => ({ lang: l, text: pick(LINES[l]) }));
      // Through the central voice queue at 'call' priority (above SOS / obstacle lines). The newest
      // call line replaces an older one still waiting; TalkBack speaks it when TalkBack is on.
      voice.stopSource('call');
      void voice.say({ priority: 'call', source: 'call', lines, screenReader: true });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [speech],
  );

  const hangUp = useCallback(
    async (spoken?: (l: Lines) => string) => {
      if (!active.current && !callIdRef.current) return;
      active.current = false;
      const id = callIdRef.current;
      callIdRef.current = null;
      await callLeave().catch(() => {});
      if (!cameraWasOn.current) await stopCamera().catch(() => {});
      if (id) void endCall(id);
      deactivateKeepAwake(KEEP_AWAKE_TAG);
      Vibration.vibrate(BUZZ_ENDED);
      setPhase('ended');
      const line = spoken ?? ((l: Lines) => l.ended);
      setMessage(line(L));
      say(line);
    },
    [L, say],
  );

  // Before joining: only what the call itself needs (microphone, Nearby devices).
  const prepareCall = async () => {
    if (!(await ensureMicrophonePermission())) throw new Error('Allow the microphone to make a call.');
    if (!(await ensureBluetoothPermission())) throw new Error('Allow Nearby devices so Tapy can reach your Meta glasses.');
  };

  // After joining: the glasses camera. It can take a while (Meta AI permission, glasses waking up),
  // so the family is already connected and hears the wearer meanwhile. If it fails, the call goes
  // on with sound only.
  const startGlassesVideo = async () => {
    try {
      await prepareMedia();
      diag('[call] glasses camera on');
    } catch (error: any) {
      console.warn('[call] glasses camera failed', error?.message ?? error);
      if (!active.current) return;
      setMessage(error?.message ?? String(error));
      say((l) => l.cameraUnavailable);
    }
  };

  // Glasses camera (no glasses connected: test builds use the phone camera instead).
  const prepareMedia = async () => {
    await ensureGlassesOrSimulate();
    let permission = await checkCameraPermission();
    if (permission !== 'granted') permission = await requestCameraPermission();
    if (permission !== 'granted') throw new Error('Allow the glasses camera in Meta AI to share your view.');
    // The session (glasses link) is always open now: look at the camera stream instead.
    cameraWasOn.current = getCameraState().stream !== 'STOPPED';
    // 7 fps from the glasses is plenty: the call sends 2 pictures a second (AgoraCall.SEND_INTERVAL_MS).
    await startCamera(7);
  };

  const failed = async (error: any) => {
    active.current = false;
    if (!cameraWasOn.current) await stopCamera().catch(() => {});
    await callLeave().catch(() => {});
    if (callIdRef.current) void endCall(callIdRef.current);
    callIdRef.current = null;
    Vibration.vibrate(BUZZ_ENDED);
    setPhase('ended');
    setMessage(error?.message ?? String(error));
    say((l) => l.failed);
  };

  // Auto-answer (wearer's phone): no tap needed. Announced out loud + a distinct vibration, and the
  // big End button stays available.
  const answerCall = useCallback(
    async (incoming: IncomingCall) => {
      setMessage(null);
      setPhase('starting');
      Vibration.vibrate(BUZZ_AUTO_ANSWER);
      if (demo) {
        active.current = true;
        setPhase('ringing');
        setDemoCall((d) => ({ ...d, videoMuted: true }));
        const demoAnswered = videoAnswered(Date.now(), true);
        if (getSettings().autoVideo) {
          videoRef.current = demoAnswered.state;
          applyVideo(videoHold(demoAnswered.state));
        } else {
          applyVideo(demoAnswered);
        }
        setTimeout(() => active.current && setDemoCall((d) => ({ ...d, remoteCount: 1 })), 1500);
        return;
      }
      try {
        await prepareCall();
        const info = await joinCall(incoming.callId);
        diag('[call] answering', info.callId);
        callIdRef.current = info.callId;
        infoRef.current = info;
        active.current = true;
        await callJoin(info, true);
        // Nothing is sent until the wearer asks for video (also if Awareness has the camera on).
        await callSetVideoMuted(true).catch(() => {});
        void activateKeepAwakeAsync(KEEP_AWAKE_TAG);
        setPhase('ringing'); // until the family member is seen in the channel
        const answered = videoAnswered(Date.now(), glassesReady() || canSimulateGlasses());
        if (getSettings().autoVideo && answered.state.phase === 'waiting') {
          // "Start video automatically" (default): no hold needed, the camera starts right away.
          videoRef.current = answered.state;
          applyVideo(videoHold(answered.state));
        } else {
          applyVideo(answered);
        }
      } catch (error: any) {
        await failed(error);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demo, say],
  );

  const begin = useCallback(
    async (watch: Watch) => {
      setMessage(null);
      setPhase('starting');
      if (demo) {
        active.current = true;
        setDemoCall((d) => ({ ...d, remoteCount: 0 }));
        setPhase('ringing');
        say((l) => l.calling);
        setTimeout(() => active.current && setDemoCall((d) => ({ ...d, remoteCount: 1 })), 4000);
        return;
      }
      try {
        await prepareCall();
        const info = await startCall(watch.id);
        diag('[call] calling', info.callId);
        callIdRef.current = info.callId;
        infoRef.current = info;
        active.current = true;
        await callJoin(info, true);
        void activateKeepAwakeAsync(KEEP_AWAKE_TAG);
        setPhase('ringing');
        say((l) => l.calling);
        void startGlassesVideo();
      } catch (error: any) {
        await failed(error);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [demo, say],
  );

  // One watch = call right away; several = big list (spoken).
  useEffect(() => {
    if (answer) {
      void answerCall(answer);
      return;
    }
    if (demo) {
      setWatchList([{ id: 'demo', name: 'Demo' }]);
      void begin({ id: 'demo', name: 'Demo' });
      return;
    }
    watches()
      .then((list) => {
        setWatchList(list);
        if (list.length === 1) void begin(list[0]);
        else if (list.length > 1) say((l) => l.pick);
        else {
          setPhase('ended');
          setMessage('No Tapy watch on this account, so there is no family to call.');
          say((l) => l.failed);
        }
      })
      .catch(() => {
        setPhase('ended');
        setMessage('Could not read your watches.');
        say((l) => l.failed);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Someone answered / everyone left / the call failed.
  useEffect(() => {
    if (!active.current) return;
    if (call.remoteCount > 0 && phase === 'ringing') {
      setPhase('in_call');
      setConnectedAt(Date.now());
      Vibration.vibrate(BUZZ_CONNECTED);
      // Answer flow: the video prompt is already playing; don't cut it off.
      if (!answer) say((l) => l.connected);
    }
  }, [call.remoteCount, call.state, phase, hangUp, L, say]);

  // --- Video request (answer flow, videoRequest.ts) ---
  const SAY: Record<VideoSay, (l: Lines) => string> = {
    prompt: (l) => l.videoPrompt,
    promptAgain: (l) => l.videoPromptAgain,
    gaveUp: (l) => l.videoGaveUp,
    starting: (l) => l.videoStarting,
    videoOn: (l) => l.cameraOn,
    denied: (l) => l.videoDenied,
    unavailable: (l) => l.videoUnavailable,
  };
  const applyVideo = (step: { state: VideoState; effects: VideoEffects }) => {
    videoRef.current = step.state;
    setVideoPhase(step.state.phase);
    const e = step.effects;
    if (e.beep) {
      void voice.earcon('aware');
      Vibration.vibrate([0, 60]);
    }
    if (e.say) say(SAY[e.say]);
    if (e.signal) {
      lastSignal.current = `video:${e.signal}`;
      void callSendSignal(lastSignal.current);
    }
    if (e.startCamera) void startVideoAfterHold();
  };
  const startVideoAfterHold = async () => {
    if (demo) {
      setTimeout(() => {
        setDemoCall((d) => ({ ...d, videoMuted: false }));
        applyVideo(videoStarted(videoRef.current));
      }, 900);
      return;
    }
    try {
      await prepareMedia();
      await callSetVideoMuted(false);
      applyVideo(videoStarted(videoRef.current));
    } catch (error: any) {
      console.warn('[call] camera after hold failed', error?.message ?? error);
      setMessage(error?.message ?? String(error));
      applyVideo(videoFailed(videoRef.current));
    }
  };
  // The hold: capture button (step 5) or the on-screen Start camera button.
  const holdForVideo = () => {
    if (!active.current || !wantsHold(videoRef.current)) return;
    applyVideo(videoHold(videoRef.current));
  };
  useEffect(
    () =>
      onCapture((e) => {
        if (e === 'startVideo') holdForVideo();
        else if (e === 'repeatPrompt' && videoRef.current.phase === 'waiting') say((l) => l.videoPrompt);
      }),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // What the capture button means on this screen (captureButton.ts): waiting for video → hold starts
  // it, short repeats the prompt; video on (or a call the wearer started) → nothing.
  useEffect(() => {
    if (phase !== 'ringing' && phase !== 'in_call') return;
    const ctx = !answer || videoPhase === 'on' || videoPhase === 'starting' ? 'inVideoCall' : videoPhase === 'waiting' ? 'callWaitingVideo' : 'inCall';
    return setCaptureContext(ctx);
  }, [phase, answer, videoPhase]);
  // Repeat the prompt / give up; re-send the family message (in-call messages are not stored).
  useEffect(() => {
    if (!answer || (phase !== 'ringing' && phase !== 'in_call')) return;
    let n = 0;
    const timer = setInterval(() => {
      if (!active.current) return;
      applyVideo(videoTick(videoRef.current, Date.now()));
      if (++n % 3 === 0 && lastSignal.current) void callSendSignal(lastSignal.current);
    }, 1000);
    return () => clearInterval(timer);
  }, [answer, phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reliability (callMachine.ts): the family dropping for a moment no longer ends the call; a failed
  // connection is rejoined (twice, with backoff) before giving up; long "reconnecting" is retried.
  const callRef = useRef(call);
  callRef.current = call;
  const [linkWord, setLinkWord] = useState<CallStatus>('connecting');
  useEffect(() => {
    if (demo || (phase !== 'ringing' && phase !== 'in_call')) return;
    let mem = FRESH_CALL;
    let last: CallStatus = 'connecting';
    let rejoining = false;
    const timer = setInterval(async () => {
      if (!active.current || rejoining) return;
      const c = callRef.current;
      const input = { native: c.state as NativeCallState, remoteCount: c.remoteCount, everConnected: phase === 'in_call' };
      const step = stepCall(input, mem, Date.now());
      mem = step.mem;
      const word = callWord(input, mem);
      if (word !== last) {
        diag('[call] status', last, '->', word, 'native', c.state, 'remote', c.remoteCount, c.error ?? '');
        if (phase === 'in_call' && word === 'reconnecting') say((l) => l.reconnecting);
        if (phase === 'in_call' && word === 'connected' && last === 'reconnecting') say((l) => l.reconnected);
        last = word;
        setLinkWord(word);
      }
      if (step.decision.kind === 'hangup') {
        diag('[call] giving up:', step.decision.reason);
        void hangUp(step.decision.reason === 'familyLeft' ? (l) => l.familyLeft : (l) => l.failed);
      } else if (step.decision.kind === 'rejoin' && infoRef.current) {
        diag('[call] rejoining', infoRef.current.callId, 'attempt', mem.rejoins);
        rejoining = true;
        try {
          await callLeave().catch(() => {});
          if (active.current) await callJoin(infoRef.current, true);
        } catch (error: any) {
          console.warn('[call] rejoin failed', error?.message ?? error);
        } finally {
          rejoining = false;
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, demo, hangUp, say]);

  // Capture light / camera covered: the native side already stopped the video (sound goes on).
  // Say it out loud, and again when the camera is back.
  // Only said when it lasts (3 s) and at most every 20 s: no "covered / back" chatter on flicker.
  const wasBlocked = useRef(false);
  const coveredSaidAt = useRef(0);
  useEffect(() => {
    if (!active.current || (phase !== 'ringing' && phase !== 'in_call')) return;
    if (call.cameraBlocked === wasBlocked.current) return;
    const timer = setTimeout(() => {
      if (!active.current || call.cameraBlocked === wasBlocked.current) return;
      wasBlocked.current = call.cameraBlocked;
      if (call.cameraBlocked) {
        if (Date.now() - coveredSaidAt.current < 20_000) return;
        coveredSaidAt.current = Date.now();
      } else if (Date.now() - coveredSaidAt.current > 60_000) {
        return; // "covered" was never said (or long ago): no need to say "back"
      }
      Vibration.vibrate(call.cameraBlocked ? BUZZ_ENDED : BUZZ_CONNECTED);
      say((l) => (call.cameraBlocked ? l.cameraCovered : l.cameraBack));
    }, call.cameraBlocked ? 3000 : 1000);
    return () => clearTimeout(timer);
  }, [call.cameraBlocked, phase, say]);

  // Ringing pulse, no-answer timeout, and the call ended from the server.
  useEffect(() => {
    if (phase !== 'ringing' && phase !== 'in_call') return;
    const startedAt = Date.now();
    const timer = setInterval(async () => {
      setNow(Date.now());
      if (phase === 'ringing') Vibration.vibrate(BUZZ_RING_PULSE);
      if (phase === 'ringing' && Date.now() - startedAt > RING_TIMEOUT_MS) return void hangUp((l) => l.noAnswer);
      const id = callIdRef.current;
      if (!id) return;
      try {
        const s = await callStatus(id);
        if (s.state === 'ended' || s.state === 'missed') void hangUp(s.state === 'missed' ? (l) => l.noAnswer : (l) => l.ended);
      } catch {
        // network blip; Agora reconnects by itself
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [phase, hangUp, L]);

  // Preview of the glasses view while the call runs (faces already blurred natively). Memory only.
  const showPreview = !demo && (phase === 'starting' || phase === 'ringing' || phase === 'in_call');
  useEffect(() => {
    if (!showPreview) {
      setPreview(null);
      return;
    }
    let stopped = false;
    let lastAt = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      try {
        const f = await getLatestFrame(50, 1500);
        if (!stopped && f && f.capturedAt !== lastAt) {
          lastAt = f.capturedAt;
          setPreview(f.jpegBase64);
        }
      } catch {
        // no frame yet; keep trying
      }
      if (!stopped) timer = setTimeout(() => void poll(), PREVIEW_EVERY_MS);
    };
    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [showPreview]);

  // Close by itself after the call ends: nothing to find on the screen.
  useEffect(() => {
    if (phase !== 'ended') return;
    const timer = setTimeout(() => navigation.canGoBack() && navigation.goBack(), CLOSE_AFTER_END_MS);
    return () => clearTimeout(timer);
  }, [phase, navigation]);

  // Leaving the app (screen off, Meta AI permission screen, a notification) no longer ends the
  // call: Tapy keeps running (keep-connected service) and the call goes on. If the glasses video
  // stops in the background, the cover check mutes it and the call carries on with sound.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (active.current) diag('[call] app', s, '(call continues)');
    });
    return () => {
      sub.remove();
      if (active.current) void hangUp();
    };
  }, [hangUp, L]);

  const tap = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});

  const toggleMute = () => {
    tap();
    const v = !call.muted;
    if (demo) setDemoCall((d) => ({ ...d, muted: v }));
    else void callSetMuted(v);
    say((l) => (v ? l.muted : l.unmuted));
  };
  const toggleSound = () => {
    tap();
    const v = !call.speaker;
    if (demo) setDemoCall((d) => ({ ...d, speaker: v }));
    else void callSetSpeaker(v);
    say((l) => (v ? l.soundSpeaker : l.soundGlasses));
  };
  const toggleCamera = () => {
    tap();
    if (answer && wantsHold(videoRef.current)) return holdForVideo();
    if (answer && videoRef.current.phase === 'starting') return;
    const v = !call.videoMuted;
    if (demo) setDemoCall((d) => ({ ...d, videoMuted: v }));
    else void callSetVideoMuted(v);
    say((l) => (v ? l.cameraOff : l.cameraOn));
  };
  const end = () => {
    tap();
    if (active.current) void hangUp(phase === 'ringing' && !answer ? (l) => l.cancelled : (l) => l.ended);
    else navigation.goBack();
  };

  const minutes = Math.floor((now - (connectedAt ?? now)) / 60000);
  const statusLine = (l: Lines) =>
    phase === 'in_call' && linkWord === 'reconnecting'
      ? l.statusReconnecting
      : phase === 'in_call' && answer && videoPhase !== 'on'
      ? l.statusAudio
      : phase === 'in_call'
      ? call.cameraBlocked
        ? `${l.statusConnected(l.minutes(minutes), call.remoteCount).split('.')[0]}. ${l.cameraCovered}`
        : l.statusConnected(l.minutes(minutes), call.remoteCount)
      : phase === 'ringing'
        ? answer
          ? l.answering
          : l.statusRinging
        : phase === 'starting'
          ? l.statusStarting
          : phase === 'pick'
            ? l.pick
            : l === L
              ? message ?? l.ended
              : l.ended;
  const statusSpoken = statusLine(L);
  const big =
    phase === 'in_call' && linkWord === 'reconnecting' ? (lang === 'ar' ? 'جاري إعادة الاتصال…' : 'Reconnecting…') : phase === 'in_call' ? (lang === 'ar' ? 'متصل' : 'Connected') : phase === 'ringing' ? (answer ? (lang === 'ar' ? 'جاري الرد…' : 'Answering…') : lang === 'ar' ? 'جاري الاتصال…' : 'Calling…') : phase === 'starting' ? (lang === 'ar' ? 'لحظة…' : 'Starting…') : phase === 'pick' ? (lang === 'ar' ? 'اتصل بـ' : 'Call') : lang === 'ar' ? 'انتهت المكالمة' : 'Call ended';
  const inCall = phase === 'ringing' || phase === 'in_call';

  const videoLive = showPreview && !!preview && !call.videoMuted && !call.cameraBlocked;
  const waitingForHold = !!answer && wantsHold(videoRef.current) && phase === 'in_call';
  const muteLabel = call.muted ? (lang === 'ar' ? 'المايك مسكّر' : 'Mic off') : lang === 'ar' ? 'المايك' : 'Mic on';
  const soundLabel = call.speaker ? (lang === 'ar' ? 'السماعة' : 'Speaker') : lang === 'ar' ? 'النظارة' : 'Glasses';
  const cameraLabel = waitingForHold
    ? lang === 'ar' ? 'شغّل الكاميرا' : 'Start camera'
    : answer && videoPhase === 'starting'
      ? lang === 'ar' ? 'جاري…' : 'Starting…'
      : call.videoMuted
        ? lang === 'ar' ? 'الكاميرا موقّفة' : 'Camera off'
        : lang === 'ar' ? 'الكاميرا' : 'Camera on';

  // Video-call layout (redesigned 25 Nov): the glasses view full screen, status on top, big round
  // controls and a wide End call at the bottom. Every target stays large and labelled for TalkBack.
  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      {/* Full-screen glasses view (memory only, faces blurred natively) */}
      {videoLive ? (
        <View style={StyleSheet.absoluteFill} accessible={false} importantForAccessibility="no-hide-descendants">
          <SmoothFrame jpegBase64={preview} style={StyleSheet.absoluteFill} resizeMode="cover" />
          <LinearGradient colors={['rgba(0,0,0,0.65)', 'transparent']} style={styles.scrimTop} />
          <LinearGradient colors={['transparent', 'rgba(0,0,0,0.75)']} style={styles.scrimBottom} />
        </View>
      ) : (
        <LinearGradient colors={[C.navyLight, C.navy, C.navyDeep]} style={StyleSheet.absoluteFill} />
      )}

      {/* Status: tap to hear it again */}
      <Pressable
        onPress={() => {
          tap();
          say(statusLine);
        }}
        accessibilityRole="button"
        accessibilityLabel={statusSpoken}
        accessibilityHint={lang === 'ar' ? 'اضغط لسماع الحالة مرة ثانية' : 'Tap to hear the status again'}
        accessibilityLiveRegion="polite"
        style={[styles.status, { marginTop: insets.top + 10 }]}
      >
        <View style={styles.statusRow}>
          {phase === 'in_call' ? <View style={[styles.liveDot, linkWord === 'reconnecting' && { backgroundColor: status.dark.warning }]} /> : null}
          <Text style={styles.statusBig} numberOfLines={1} adjustsFontSizeToFit>
            {big}
          </Text>
          {phase === 'in_call' ? <Text style={styles.timer}>{formatClock(now - (connectedAt ?? now))}</Text> : null}
        </View>
        {phase === 'ended' && message ? (
          <Text style={styles.statusSmall} numberOfLines={3}>
            {message}
          </Text>
        ) : null}
        <View style={styles.hearAgain}>
          <Ionicons name="volume-high" size={16} color={C.greenSoft} />
          <Text style={styles.hearAgainText}>{lang === 'ar' ? 'اضغط لسماع الحالة' : 'Tap to hear the status'}</Text>
        </View>
        {demo ? <Text style={styles.demo}>DEMO</Text> : null}
        {IS_TEST_BUILD && phase === 'in_call' && !demo ? (
          <Text style={styles.debug} numberOfLines={2}>
            video sent: {call.framesSent} frames{call.cameraBlocked ? ' · camera covered' : ''}
            {call.events?.length ? `
${call.events[call.events.length - 1]}` : ''}
          </Text>
        ) : null}
      </Pressable>

      {/* Centre: what the glasses see, or what is happening */}
      <View style={styles.centre} accessible={false}>
        {phase === 'pick' && watchList.length > 1 ? (
          <View style={styles.pickList}>
            {watchList.map((w) => (
              <Pressable
                key={w.id}
                onPress={() => {
                  tap();
                  void begin(w);
                }}
                style={styles.pickItem}
                accessibilityRole="button"
                accessibilityLabel={lang === 'ar' ? `اتصال فيديو بعائلة ${w.name}` : `Video call the family of ${w.name}`}
              >
                <Ionicons name="videocam" size={40} color={C.white} />
                <Text style={styles.pickText} numberOfLines={1} adjustsFontSizeToFit>
                  {w.name}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : waitingForHold ? (
          <Pressable
            onPress={toggleCamera}
            accessibilityRole="button"
            accessibilityLabel={lang === 'ar' ? 'شغّل الكاميرا. أو اضغط مطوّل على زر التصوير في النظارة' : 'Start the camera. Or hold the capture button on your glasses'}
            style={({ pressed }) => [styles.startCamera, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="videocam" size={44} color={ink[950]} />
            <Text style={styles.startCameraText}>{lang === 'ar' ? 'شغّل الكاميرا' : 'Start camera'}</Text>
            <Text style={styles.startCameraHint}>{lang === 'ar' ? 'أو اضغط مطوّل على زر التصوير' : 'or hold the capture button'}</Text>
          </Pressable>
        ) : !videoLive && (inCall || phase === 'starting') ? (
          <View style={styles.waiting}>
            <View style={styles.avatar}>
              <Ionicons name={call.videoMuted || call.cameraBlocked ? 'videocam-off' : 'glasses'} size={54} color={C.white} />
            </View>
            <Text style={styles.waitingText}>
              {call.cameraBlocked
                ? lang === 'ar' ? 'الكاميرا مغطّاة · الفيديو موقّف' : 'Camera covered · video stopped'
                : call.videoMuted && phase === 'in_call'
                  ? lang === 'ar' ? 'الكاميرا موقّفة · عائلتك تسمعك' : 'Camera off · your family can hear you'
                  : lang === 'ar' ? 'لحظة…' : 'Connecting…'}
            </Text>
          </View>
        ) : null}
        {videoLive ? (
          <Text style={styles.previewTag}>{lang === 'ar' ? 'عائلتك تشوف هالصورة · الوجوه مموّهة' : 'Your family sees this · faces blurred'}</Text>
        ) : null}
      </View>

      {/* Controls */}
      <View style={[styles.bottom, { paddingBottom: insets.bottom + 14 }]}>
        {phase === 'in_call' ? (
          <View style={styles.controlRow}>
            <RoundControl
              icon={call.muted ? 'mic-off' : 'mic'}
              label={muteLabel}
              a11y={call.muted ? (lang === 'ar' ? 'المايك مسكّر. اضغط للتشغيل' : 'Microphone off. Tap to turn on') : lang === 'ar' ? 'المايك شغّال. اضغط للكتم' : 'Microphone on. Tap to mute'}
              onPress={toggleMute}
              active={!call.muted}
              warn={call.muted}
            />
            <RoundControl
              icon={call.speaker ? 'volume-high' : 'glasses'}
              label={soundLabel}
              a11y={call.speaker ? (lang === 'ar' ? 'الصوت على السماعة. اضغط للنظارة' : 'Sound on the phone speaker. Tap for the glasses') : lang === 'ar' ? 'الصوت في النظارة. اضغط للسماعة' : 'Sound in the glasses. Tap for the phone speaker'}
              onPress={toggleSound}
              active
            />
            <RoundControl
              icon={call.videoMuted ? 'videocam-off' : 'videocam'}
              label={cameraLabel}
              a11y={call.videoMuted ? (lang === 'ar' ? 'الكاميرا موقّفة. اضغط للتشغيل' : 'Camera off, your family cannot see you. Tap to turn on') : lang === 'ar' ? 'الكاميرا شغّالة. اضغط للإيقاف' : 'Camera on, your family can see your view. Tap to turn off'}
              onPress={toggleCamera}
              active={!call.videoMuted}
              warn={waitingForHold}
            />
          </View>
        ) : null}

        {inCall || phase === 'starting' ? (
          <Pressable
            onPress={end}
            accessibilityRole="button"
            accessibilityLabel={phase === 'in_call' ? (lang === 'ar' ? 'إنهاء المكالمة' : 'End call') : lang === 'ar' ? 'إلغاء المكالمة' : 'Cancel call'}
            style={({ pressed }) => [styles.endButton, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="call" size={40} color={C.white} style={{ transform: [{ rotate: '135deg' }] }} />
            <Text style={styles.endText}>{phase === 'in_call' ? (lang === 'ar' ? 'إنهاء' : 'End call') : lang === 'ar' ? 'إلغاء' : 'Cancel'}</Text>
          </Pressable>
        ) : phase === 'ended' && watchList.length > 0 ? (
          <Pressable
            onPress={() => {
              tap();
              if (watchList.length === 1) void begin(watchList[0]);
              else setPhase('pick');
            }}
            accessibilityRole="button"
            accessibilityLabel={lang === 'ar' ? 'اتصل مرة ثانية' : 'Call again'}
            style={({ pressed }) => [styles.endButton, styles.againButton, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="videocam" size={40} color={C.white} />
            <Text style={styles.endText}>{lang === 'ar' ? 'اتصل مرة ثانية' : 'Call again'}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

// Big round call control: 84 pt circle + label underneath (one touch target).
function RoundControl({
  icon,
  label,
  a11y,
  onPress,
  active,
  warn,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  a11y: string;
  onPress: () => void;
  active?: boolean;
  warn?: boolean;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} style={({ pressed }) => [styles.control, pressed && { opacity: 0.8 }]}>
      <View style={[styles.controlCircle, active && styles.controlActive, warn && styles.controlWarn]}>
        <Ionicons name={icon} size={36} color={warn ? ink[950] : active ? ink[950] : C.white} />
      </View>
      <Text style={styles.controlText} numberOfLines={1} adjustsFontSizeToFit>
        {label}
      </Text>
    </Pressable>
  );
}

function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.navyDeep },
  scrimTop: { position: 'absolute', left: 0, right: 0, top: 0, height: 220 },
  scrimBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 340 },
  status: {
    marginHorizontal: 16,
    borderRadius: 24,
    backgroundColor: C.glass,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
    gap: 4,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  liveDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: status.dark.success },
  statusBig: { color: C.white, fontFamily: 'Tajawal-Bold', fontSize: 34, lineHeight: 42, flexShrink: 1 },
  timer: { color: ink[150], fontFamily: 'Tajawal-Bold', fontSize: 24, fontVariant: ['tabular-nums'] },
  statusSmall: { color: ink[150], fontFamily: 'Tajawal-Medium', fontSize: 17, textAlign: 'center' },
  hearAgain: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hearAgainText: { color: C.greenSoft, fontFamily: 'Tajawal-Medium', fontSize: 14 },
  demo: { position: 'absolute', top: 8, right: 14, color: C.greenSoft, fontFamily: 'Tajawal-Bold', fontSize: 11, letterSpacing: 1.5 },
  debug: { color: 'rgba(255,255,255,0.55)', fontFamily: 'monospace', fontSize: 11 },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  waiting: { alignItems: 'center', gap: 16 },
  avatar: {
    width: 132,
    height: 132,
    borderRadius: 66,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  waitingText: { color: ink[150], fontFamily: 'Tajawal-Bold', fontSize: 20, textAlign: 'center' },
  startCamera: {
    alignSelf: 'stretch',
    marginHorizontal: 8,
    borderRadius: 32,
    backgroundColor: status.dark.warning,
    paddingVertical: 28,
    alignItems: 'center',
    gap: 6,
  },
  startCameraText: { color: ink[950], fontFamily: 'Tajawal-Bold', fontSize: 32 },
  startCameraHint: { color: ink[900], fontFamily: 'Tajawal-Medium', fontSize: 16 },
  previewTag: {
    position: 'absolute',
    bottom: 12,
    color: C.white,
    fontFamily: 'Tajawal-Bold',
    fontSize: 13,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    overflow: 'hidden',
  },
  pickList: { alignSelf: 'stretch', gap: 12 },
  pickItem: { height: 120, flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 24, borderRadius: 28, backgroundColor: C.green },
  pickText: { flex: 1, color: C.white, fontFamily: 'Tajawal-Bold', fontSize: 30 },
  bottom: { paddingHorizontal: 16, gap: 16 },
  controlRow: { flexDirection: 'row', justifyContent: 'space-around' },
  control: { alignItems: 'center', gap: 8, minWidth: 96 },
  controlCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlActive: { backgroundColor: C.white, borderColor: C.white },
  controlWarn: { backgroundColor: status.dark.warning, borderColor: status.dark.warning },
  controlText: { color: C.white, fontFamily: 'Tajawal-Bold', fontSize: 17 },
  endButton: {
    height: 88,
    borderRadius: 44,
    backgroundColor: C.red,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  againButton: { backgroundColor: C.green },
  endText: { color: C.white, fontFamily: 'Tajawal-Bold', fontSize: 28 },
});
