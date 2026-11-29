// Family side of the glasses video call: shows ONLY the Meta glasses video, full screen
// (no self-view or other video tiles).
// - Incoming (`call`): the wearer called; rings, then Accept / Decline.
// - Outgoing (`outgoing`): this family member calls the wearer ("See through the glasses"); the
//   wearer's phone answers by itself, so this screen just connects and waits for the video.
// The family member talks back with the phone microphone; their own camera is never used.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StatusBar, StyleSheet, Text, Vibration, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { CallVideoView, callJoin, callLeave, callSetMuted, callSetSpeaker, ensureMicrophonePermission, useCallState } from '../../../modules/tapy-glasses';
import { callStatus, declinedCallIds, endCall, joinCall, ownCallIds, startCall, type CallInfo, type IncomingCall } from './callClient.ts';
import { FRESH_CALL, callStatus as callWord, stepCall, type CallStatus, type NativeCallState } from './callMachine.ts';
import { IS_TEST_BUILD } from '../../../components/TestBuildBanner';
import { C, CallHeader, ControlBar, DemoGlassesVideo, PulseAvatar, RoundButton, formatDuration } from './callUi.tsx';
import { diag } from '../../glasses/diag.ts';

const KEEP_AWAKE_TAG = 'aman-family-call';
const RING_PATTERN = [0, 900, 700];

type Phase = 'ringing' | 'joining' | 'calling' | 'in_call' | 'ended';

export function IncomingCallScreen({ navigation, route }: any) {
  const insets = useSafeAreaInsets();
  const outgoing: { watchId: string; name: string } | null = route.params.outgoing ?? null;
  const incoming: IncomingCall = route.params.call ?? { callId: '', watchId: outgoing?.watchId ?? '', callerName: outgoing?.name ?? '', state: 'ringing', startedAt: 0 };
  const callId = useRef(incoming.callId);
  // Demo (test builds): no server, no glasses; the phone camera stands in for the glasses video.
  const demo = route.params.demo === true;
  const realCall = useCallState();
  const [demoCall, setDemoCall] = useState({ muted: false, speaker: true });
  const call = demo ? { ...realCall, ...demoCall, state: 'connected' as const, error: null, remoteVideoUid: 1 } : realCall;
  const setMuted = (v: boolean) => (demo ? setDemoCall((d) => ({ ...d, muted: v })) : callSetMuted(v));
  const setSpeaker = (v: boolean) => (demo ? setDemoCall((d) => ({ ...d, speaker: v })) : callSetSpeaker(v));
  const [phase, setPhase] = useState<Phase>(outgoing ? 'calling' : 'ringing');
  const [message, setMessage] = useState<string | null>(null);
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const joined = useRef(false);

  const finish = useCallback(async (reason: string) => {
    Vibration.cancel();
    // Our own outgoing call: end it for the wearer too.
    if (outgoing && callId.current) void endCall(callId.current);
    if (joined.current) {
      joined.current = false;
      await callLeave().catch(() => {});
    }
    deactivateKeepAwake(KEEP_AWAKE_TAG);
    setPhase('ended');
    setMessage(reason);
    setTimeout(() => navigation.canGoBack() && navigation.goBack(), 1800);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation]);

  // Outgoing: start the call to the wearer and join straight away (we watch, they send video).
  useEffect(() => {
    if (!outgoing) return;
    if (demo) {
      const t = setTimeout(() => {
        setConnectedAt(Date.now());
        setPhase('in_call');
      }, 1500);
      return () => clearTimeout(t);
    }
    (async () => {
      try {
        if (!(await ensureMicrophonePermission())) throw new Error('Allow the microphone to call.');
        const info = await startCall(outgoing.watchId, 'wearer');
        callId.current = info.callId;
        ownCallIds.add(info.callId);
        infoRef.current = info;
        diag('[call] calling the glasses', info.callId);
        await callJoin(info, false);
        joined.current = true;
        void activateKeepAwakeAsync(KEEP_AWAKE_TAG);
      } catch (error: any) {
        void finish(error?.message ?? String(error));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Outgoing: the wearer's phone joined (auto-answer).
  useEffect(() => {
    if (phase === 'calling' && call.remoteCount > 0) {
      setConnectedAt(Date.now());
      setPhase('in_call');
    }
  }, [phase, call.remoteCount]);

  // Ring until answered.
  useEffect(() => {
    if (phase !== 'ringing') return;
    Vibration.vibrate(RING_PATTERN, true);
    return () => Vibration.cancel();
  }, [phase]);

  // The caller hung up, or nobody answered in time.
  useEffect(() => {
    if (phase === 'ended') return;
    const timer = setInterval(async () => {
      setNow(Date.now());
      if (demo) return;
      if (!callId.current) return;
      try {
        const s = await callStatus(callId.current);
        if (s.state === 'ended' || s.state === 'missed') {
          void finish(
            phase === 'in_call'
              ? 'Call ended'
              : outgoing
                ? `No answer. Is Tapy open on ${incoming.callerName}'s phone, with "I wear the glasses" chosen on the Glasses tab?`
                : 'Missed call',
          );
        }
      } catch {
        // keep going; Agora reconnects by itself
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [phase, incoming.callerName, outgoing, finish, demo]);

  // Reliability (callMachine.ts): the glasses phone dropping for a moment no longer ends the call;
  // a failed connection is rejoined (twice, with backoff) before giving up.
  const callRef = useRef(call);
  callRef.current = call;
  const infoRef = useRef<CallInfo | null>(null);
  const [linkWord, setLinkWord] = useState<CallStatus>('connecting');
  useEffect(() => {
    if (demo || phase !== 'in_call') return;
    let mem = FRESH_CALL;
    let last: CallStatus = 'connecting';
    let rejoining = false;
    const timer = setInterval(async () => {
      if (rejoining || !joined.current) return;
      const c = callRef.current;
      const input = { native: c.state as NativeCallState, remoteCount: c.remoteCount, everConnected: true };
      const step = stepCall(input, mem, Date.now());
      mem = step.mem;
      const word = callWord(input, mem);
      if (word !== last) {
        diag('[call] status', last, '->', word, 'native', c.state, 'remote', c.remoteCount, c.error ?? '');
        last = word;
        setLinkWord(word);
      }
      if (step.decision.kind === 'hangup') {
        diag('[call] giving up:', step.decision.reason);
        void finish(step.decision.reason === 'familyLeft' ? 'The glasses left the call.' : c.error ?? 'Call failed. Check the internet on both phones.');
      } else if (step.decision.kind === 'rejoin' && infoRef.current) {
        diag('[call] rejoining', infoRef.current.callId, 'attempt', mem.rejoins);
        rejoining = true;
        try {
          await callLeave().catch(() => {});
          await callJoin(infoRef.current, false);
        } catch (error: any) {
          console.warn('[call] rejoin failed', error?.message ?? error);
        } finally {
          rejoining = false;
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, demo, finish]);

  useEffect(() => () => {
    Vibration.cancel();
    if (joined.current) void callLeave();
    deactivateKeepAwake(KEEP_AWAKE_TAG);
  }, []);

  const accept = async () => {
    Vibration.cancel();
    setPhase('joining');
    if (demo) {
      setTimeout(() => {
        setConnectedAt(Date.now());
        setPhase('in_call');
      }, 900);
      return;
    }
    try {
      if (!(await ensureMicrophonePermission())) throw new Error('Allow the microphone to answer.');
      const info = await joinCall(incoming.callId);
      infoRef.current = info;
      diag('[call] accepted', info.callId);
      await callJoin(info, false);
      joined.current = true;
      void activateKeepAwakeAsync(KEEP_AWAKE_TAG);
      setConnectedAt(Date.now());
      setPhase('in_call');
    } catch (error: any) {
      void finish(error?.message ?? String(error));
    }
  };

  const decline = () => {
    declinedCallIds.add(incoming.callId);
    void finish('Declined');
  };

  // The glasses stopped sending video (capture light covered, or paused by the wearer): say so
  // instead of a frozen or black picture. The call goes on with sound.
  // What the wearer's phone says about its video (in-call message, see videoRequest.ts): sound
  // first, video after they hold the capture button.
  const who = incoming.callerName;
  const WEARER_VIDEO: Record<string, { title: string; note: string }> = {
    'video:waiting': { title: `Waiting for ${who} to start the camera`, note: 'They hold the capture button on their glasses. You can talk now.' },
    'video:starting': { title: 'Starting the glasses camera…', note: 'The video appears in a moment.' },
    'video:gaveUp': { title: `${who} hasn't started the camera`, note: 'You can keep talking. They can start it any time.' },
    'video:denied': { title: "The glasses camera couldn't start", note: 'You can still talk.' },
    'video:unavailable': { title: `${who}'s glasses aren't connected`, note: 'Sound only. You can still talk.' },
  };
  const wearerVideo = call.remoteSignal ? WEARER_VIDEO[call.remoteSignal] ?? null : null;
  // "Camera off on the glasses" only when it lasts (2.5 s): brief pauses keep the last picture.
  const [offSteady, setOffSteady] = useState(false);
  useEffect(() => {
    if (!call.remoteVideoOff) {
      setOffSteady(false);
      return;
    }
    const t = setTimeout(() => setOffSteady(true), 2500);
    return () => clearTimeout(t);
  }, [call.remoteVideoOff]);
  const videoOff = phase === 'in_call' && call.remoteVideoOff && offSteady;
  // Once the glasses video has played, keep the view (last picture) through short pauses.
  const [everLive, setEverLive] = useState(false);
  useEffect(() => {
    if (call.remoteVideoLive) setEverLive(true);
  }, [call.remoteVideoLive]);
  const hasVideo = phase === 'in_call' && call.remoteVideoUid !== null && (everLive || (call.remoteVideoLive ?? true)) && !videoOff;
  const status =
    phase === 'ringing'
      ? 'Incoming video call · Meta glasses'
      : phase === 'calling'
        ? 'Connecting to the glasses…'
        : phase === 'joining'
        ? 'Connecting…'
        : phase === 'in_call'
          ? `${formatDuration(now - (connectedAt ?? now))}${linkWord === 'reconnecting' ? ' · reconnecting…' : ''}`
          : message ?? 'Call ended';

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <LinearGradient colors={[C.navyLight, C.navy, C.navyDeep]} style={StyleSheet.absoluteFill} />

      {/* Full-screen glasses video */}
      {phase === 'in_call' ? demo ? <DemoGlassesVideo style={StyleSheet.absoluteFill} /> : <CallVideoView style={StyleSheet.absoluteFill} /> : null}

      {!hasVideo ? (
        <View style={[styles.centre, videoOff && styles.centreCover]}>
          <PulseAvatar icon={phase === 'ended' ? 'call-outline' : 'glasses'} pulsing={phase !== 'ended'} />
          {phase === 'in_call' && wearerVideo ? (
            <>
              <Text style={styles.centreTitle}>{wearerVideo.title}</Text>
              <Text style={styles.centreNote}>{wearerVideo.note}</Text>
            </>
          ) : videoOff ? (
            <>
              <Text style={styles.centreTitle}>Camera off on the glasses</Text>
              <Text style={styles.centreNote}>The camera is covered or paused. You can still talk.</Text>
            </>
          ) : phase === 'in_call' ? (
            <Text style={styles.centreNote}>Waiting for the glasses video…</Text>
          ) : null}
          {/* Test builds: why the call ended (native call events, newest last). */}
          {phase === 'ended' && IS_TEST_BUILD && call.events?.length ? (
            <Text style={styles.callLog} selectable>
              {call.events.slice(-6).join(String.fromCharCode(10))}
            </Text>
          ) : null}
        </View>
      ) : null}

      <CallHeader topInset={insets.top} name={incoming.callerName} status={status} live={phase === 'in_call'} demo={demo} />

      <ControlBar bottomInset={insets.bottom}>
        {phase === 'ringing' ? (
          <>
            <RoundButton icon="call" label="Decline" kind="end" size={70} onPress={decline} />
            <RoundButton icon="videocam" label="Accept" kind="accept" size={70} onPress={accept} />
          </>
        ) : phase === 'in_call' || phase === 'joining' || phase === 'calling' ? (
          <>
            <RoundButton icon={call.speaker ? 'volume-high' : 'ear'} label={call.speaker ? 'Speaker' : 'Earpiece'} on={call.speaker} onPress={() => setSpeaker(!call.speaker)} />
            <RoundButton icon={call.muted ? 'mic-off' : 'mic'} label={call.muted ? 'Muted' : 'Mute'} on={call.muted} onPress={() => setMuted(!call.muted)} />
            <RoundButton icon="call" label="End" kind="end" size={66} onPress={() => finish('Call ended')} />
          </>
        ) : (
          <RoundButton icon="close" label="Close" size={66} onPress={() => navigation.goBack()} />
        )}
      </ControlBar>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.navy },
  centre: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', paddingBottom: 90, gap: 6 },
  centreCover: { backgroundColor: C.navyDeep },
  centreTitle: { color: '#FFFFFF', fontFamily: 'Tajawal-Bold', fontSize: 22, textAlign: 'center', marginTop: 10 },
  centreNote: { color: C.muted, fontFamily: 'Tajawal-Medium', fontSize: 15.5, textAlign: 'center' },
  callLog: { marginTop: 18, marginHorizontal: 24, color: 'rgba(255,255,255,0.6)', fontSize: 11, lineHeight: 16, fontFamily: 'monospace' },
});
