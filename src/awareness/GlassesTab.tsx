// The Glasses tab (dark, monochrome, animated; see GLASSES_AUDIT.md). Two roles:
//  - Family (default): one "Open live view" card per watch → video call to the wearer's phone,
//    which answers by itself; plus "your own glasses" (watch alerts spoken on them).
//  - Wearer's phone (set up once, from a small link at the bottom): Awareness for the person wearing
//    the glasses (Start / Stop, "What's in front of me?") and automatic answering of family calls.
//    The wearer is blind or low-vision: every state is spoken; visuals are a bonus, never the only cue.
// Same pipelines as before (AwarenessController → proxy → fixed spoken templates; Agora calls).
// Pictures stay in memory; faces are pixelated natively before they are shown or sent.
// Prototype only, NOT a mobility aid.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, RefreshControl, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import {
  ensureBluetoothPermission,
  getLatestFrame,
  isMockActive,
  mock,
  prepareArabic,
  startRegistration,
  useGlassesCameraState,
  useGlassesState,
} from '../../modules/tapy-glasses';
import { summarize } from '../glasses/glassesState';
import { useCheckGlassesOnFocus, useGlassesLink } from '../glasses/linkManager.ts';
import { VoiceOutputRow } from '../glasses/VoiceOutputRow.tsx';
import { VoiceChoiceRow } from '../glasses/VoiceChoiceRow.tsx';
import { WearerSettingsSheet } from './WearerSettingsSheet.tsx';
import { useCallWatchStatus } from './call/IncomingCallWatcher';
import { pushToTalk } from './talk.ts';
import { watches, type Watch } from '../glasses/glassesAlerts';
// @ts-ignore: plain JS context module
import { useLanguage } from '../../context/LanguageContext';
import { darkTheme, motion, radius, space, useDesign } from '../design/index.ts';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  ListRow,
  Segmented,
  Sheet,
  SkeletonCard,
  StatusPill,
  Toggle,
  Touchable,
  useOnline,
} from '../design/components/index.ts';
import {
  ConnectCard,
  ConnectionPill,
  GlassesArt,
  GlassesScaffold,
  VoiceOrb,
  glassesStatusView,
  linkReasonText,
  SmoothFrame,
  openMetaAiStore,
  useGlassesAnnouncements,
  type GlassesStatusView,
  type OrbState,
} from '../design/glasses/index.ts';
import { SPEECH_LABELS, updateSettings, useAmanSettings } from './amanSettings.ts';
import { AwarenessController, type AwarenessStats } from './awarenessController.ts';
import { GlassesCameraSource } from './GlassesCameraSource.ts';
import { canSimulateGlasses, ensureGlassesOrSimulate } from './simulatedGlasses.ts';
import type { SpeechLanguage } from './phrases.en.ts';
import { AWARENESS_TEXT as T, CAMERA_ERROR_TEXT, DIRECTION_LABEL, EVENT_LABEL } from './strings.en.ts';

const KEEP_AWAKE_TAG = 'aman-glasses-awareness';
const PREVIEW_EVERY_MS = 100; // up to ~10 pictures a second while on (smooth live view), memory only
const SPEAKING_MS = 3500; // how long the orb shows "speaking" after an answer
const LANGUAGES: SpeechLanguage[] = ['en', 'ar'];
const TAB_BAR_ROOM = 110;

type Tr = (key: string, opts?: object) => string;

export function GlassesTab({ navigation }: any) {
  const { t } = useLanguage() as { t: Tr };
  const settings = useAmanSettings();
  const wearer = settings.wearerPhone;
  const link = useGlassesLink();
  useCheckGlassesOnFocus();

  return (
    <GlassesScaffold
      title={t('glassesUi.title')}
      eyebrow={wearer ? t('glassesUi.wearer.eyebrow') : t('glassesUi.family.eyebrow')}
      bottomInset={TAB_BAR_ROOM}
      // Pull down: a real check of the glasses connection (and a retry if it is down).
      scrollProps={{
        refreshControl: (
          <RefreshControl refreshing={link.refreshing} onRefresh={() => void link.refresh()} tintColor={darkTheme.color.text} colors={[darkTheme.color.canvas]} progressBackgroundColor={darkTheme.color.text} />
        ),
      }}
    >
      {wearer ? <WearerView t={t} /> : <FamilyView navigation={navigation} t={t} />}
      <PhoneRoleLink wearer={wearer} t={t} />
    </GlassesScaffold>
  );
}

// Which phone this is, changed rarely: a small link at the bottom; set-up asks once in a sheet.
function PhoneRoleLink({ wearer, t }: { wearer: boolean; t: Tr }) {
  const [ask, setAsk] = useState(false);
  const d = useDesign();
  return (
    <>
      <Touchable
        onPress={() => (wearer ? void updateSettings({ wearerPhone: false }) : setAsk(true))}
        scaleTo={0.98}
        style={styles.roleLink}
        accessibilityLabel={wearer ? t('glassesUi.role.toFamily') : t('glassesUi.role.toWearer')}
      >
        <Ionicons name={wearer ? 'people-outline' : 'glasses-outline'} size={18} color={d.color.textTertiary} />
        <AppText variant="caption" tone="tertiary" align="center" style={styles.roleLinkText}>
          {wearer ? t('glassesUi.role.toFamily') : t('glassesUi.role.toWearer')}
        </AppText>
      </Touchable>
      <Sheet visible={ask} onClose={() => setAsk(false)} title={t('glassesUi.role.confirmTitle')} closeLabel={t('common.close')}>
        <View style={{ gap: space[4] }}>
          <AppText variant="body" tone="secondary">
            {t('glassesUi.role.confirmBody')}
          </AppText>
          <Button
            title={t('glassesUi.role.setUp')}
            icon="glasses-outline"
            onPress={() => {
              setAsk(false);
              void updateSettings({ wearerPhone: true });
            }}
          />
          <Button variant="ghost" title={t('common.cancel')} onPress={() => setAsk(false)} haptic={false} />
        </View>
      </Sheet>
    </>
  );
}

// Connect / reconnect the glasses (opens Meta AI; the result arrives as a state change).
function useConnect(t: Tr) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = useCallback(
    async (action: NonNullable<GlassesStatusView['action']>) => {
      if (action === 'install_meta_ai' || action === 'update') return openMetaAiStore();
      setBusy(true);
      setProblem(null);
      try {
        if (!(await ensureBluetoothPermission())) {
          setProblem(t('glassesUi.bluetoothNeeded'));
          return;
        }
        if (isMockActive()) await mock('disable'); // leave the phone-camera test mode
        await startRegistration();
      } catch (error: any) {
        setProblem(error?.message ?? String(error));
      } finally {
        setBusy(false);
      }
    },
    [t],
  );
  return { busy, problem, run };
}

// ---------------------------------------------------------------- wearer

function WearerView({ t }: { t: Tr }) {
  const d = useDesign();
  const sourceRef = useRef(new GlassesCameraSource());
  const controllerRef = useRef(new AwarenessController(sourceRef.current));
  const settings = useAmanSettings();
  controllerRef.current.setLanguage(settings.speech);

  const glassesState = useGlassesState();
  const link = useGlassesLink();
  const callWatch = useCallWatchStatus();
  // Demo safety: the wearer's phone stays awake on this tab, so family calls are always seen.
  useEffect(() => {
    void activateKeepAwakeAsync('aman-wearer-ready');
    return () => {
      void deactivateKeepAwake('aman-wearer-ready');
    };
  }, []);
  const view = glassesStatusView(summarize(glassesState), { simulated: isMockActive(), registrationError: glassesState.registrationError, link: link.view });
  const onAction = (a: NonNullable<GlassesStatusView['action']>) => (a === 'refresh' ? void link.refresh() : void connect.run(a));
  const camera = useGlassesCameraState();
  const connect = useConnect(t);
  const [stats, setStats] = useState<AwarenessStats>(controllerRef.current.getStats());
  const [preview, setPreview] = useState<string | null>(null);
  const [sceneText, setSceneText] = useState<string | null>(null);
  const [speakingUntil, setSpeakingUntil] = useState(0);
  const [busy, setBusy] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  useEffect(() => {
    const controller = controllerRef.current;
    const unsubscribe = controller.subscribe(setStats);
    return () => {
      unsubscribe();
      controller.stop(false);
      deactivateKeepAwake(KEEP_AWAKE_TAG);
    };
  }, []);

  // Arabic captions model, fetched once in the background when Arabic is wanted.
  useEffect(() => {
    if (settings.speech !== 'en') void prepareArabic();
  }, [settings.speech]);

  // Live picture while on (faces already blurred natively, memory only).
  useEffect(() => {
    if (!stats.running) {
      deactivateKeepAwake(KEEP_AWAKE_TAG);
      setPreview(null);
      return;
    }
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG);
    let stopped = false;
    let lastAt = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      try {
        const f = await getLatestFrame(50, 2000);
        if (!stopped && f && f.capturedAt !== lastAt) {
          lastAt = f.capturedAt;
          setPreview(f.jpegBase64);
        }
      } catch {
        // no picture yet
      }
      if (!stopped) timer = setTimeout(() => void poll(), PREVIEW_EVERY_MS);
    };
    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [stats.running]);

  // DAT only delivers frames while the app is in the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && controllerRef.current.getStats().running) sourceRef.current.fail('backgrounded');
    });
    return () => sub.remove();
  }, []);

  // "Speaking" lasts a moment after an answer arrives.
  const [, force] = useState(0);
  useEffect(() => {
    if (speakingUntil <= Date.now()) return;
    const id = setTimeout(() => force((x) => x + 1), speakingUntil - Date.now() + 20);
    return () => clearTimeout(id);
  }, [speakingUntil]);

  const toggle = async () => {
    const controller = controllerRef.current;
    if (stats.running) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      return controller.stop();
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setSceneText(null);
    setStartError(null);
    setBusy(true);
    try {
      // No glasses connected: test builds use the phone camera instead (simulated glasses).
      await ensureGlassesOrSimulate();
    } catch (error: any) {
      setStartError(error?.message ?? String(error));
      return;
    } finally {
      setBusy(false);
    }
    await controller.start();
  };

  const describe = () => {
    Haptics.selectionAsync().catch(() => {});
    setSceneText(
      controllerRef.current.describe((text) => {
        setSceneText(text);
        setSpeakingUntil(Date.now() + SPEAKING_MS);
      }),
    );
  };

  const registered = view.key === 'connected' || view.key === 'not_nearby' || view.key === 'update';
  const canStart = registered || canSimulateGlasses();
  const problem = stats.cameraError
    ? CAMERA_ERROR_TEXT[stats.cameraError]
    : stats.running && (stats.paused || stats.proxy === 'down')
      ? T.statusNoConnection
      : null;
  const event = stats.running ? stats.lastAnalysis?.events[0] : undefined;
  const thinking = sceneText === 'Looking…';
  const orb: OrbState = !stats.running
    ? 'idle'
    : problem
      ? 'warning'
      : thinking
        ? 'thinking'
        : speakingUntil > Date.now()
          ? 'speaking'
          : 'watching';
  // The big connect card only when nothing can start yet (no glasses and no test camera).
  const showFullConnect = !stats.running && !canStart && (view.key === 'not_connected' || view.key === 'no_meta_ai' || view.key === 'error' || view.key === 'connecting');

  return (
    <View style={{ gap: space[4] }}>
      {/* Glasses: full connect experience when needed, otherwise a compact status strip */}
      {showFullConnect ? (
        <ConnectCard view={view} t={t} busy={connect.busy} onAction={onAction} heroSize={260} onRefresh={() => void link.refresh()} refreshing={link.refreshing} />
      ) : (
        <GlassesStrip view={view} t={t} busy={connect.busy} onAction={onAction} onRefresh={() => void link.refresh()} refreshing={link.refreshing} />
      )}
      {connect.problem ? <ErrorState compact title={t('glassesUi.state.error.label')} body={connect.problem} onRetry={() => void connect.run('connect')} retryLabel={t('glassesUi.action.retry')} /> : null}

      {/* Awareness */}
      <Card padding={space[5]} radiusSize="xl" elevation="mid">
        {stats.running && preview ? (
          <Animated.View entering={FadeIn.duration(motion.slow)} style={[styles.preview, { backgroundColor: d.color.surfaceSunken }]} accessible={false} importantForAccessibility="no-hide-descendants">
            {/* Smooth live feed: no blank frames between pictures (P2). */}
            <SmoothFrame jpegBase64={preview} style={StyleSheet.absoluteFill} resizeMode="cover" />
            <View style={styles.previewTag}>
              <StatusPill tone="neutral" label={isMockActive() ? t('glassesUi.wearer.previewPhone') : t('glassesUi.wearer.previewGlasses')} size="sm" onDark />
            </View>
            {event && event.type !== 'none' ? (
              <Animated.View key={`${event.type}-${event.direction}`} entering={FadeInDown.duration(motion.base)} exiting={FadeOut.duration(motion.fast)} style={[styles.detection, { backgroundColor: d.color.glass }]}>
                <Ionicons name={event.type === 'obstacle_ahead' || event.type === 'stairs' ? 'warning' : 'hand-left-outline'} size={20} color={event.type === 'obstacle_ahead' || event.type === 'stairs' ? d.color.warning : d.color.text} />
                <AppText variant="bodyStrong" style={{ paddingTop: 2 }}>
                  {EVENT_LABEL[event.type]} · {DIRECTION_LABEL[event.direction] ?? event.direction}
                </AppText>
              </Animated.View>
            ) : null}
          </Animated.View>
        ) : (
          <View style={styles.orbArea}>
            <VoiceOrb state={orb} size={196} />
          </View>
        )}

        <View style={styles.orbText} accessibilityLiveRegion="polite">
          <AppText variant="headline" align="center">
            {problem ?? (stats.running && !preview ? t('glassesUi.wearer.starting') : t(`glassesUi.wearer.orb.${orb}`))}
          </AppText>
          {!stats.running ? (
            <AppText variant="callout" tone="secondary" align="center">
              {t('glassesUi.wearer.idleHint')}
            </AppText>
          ) : null}
          {stats.cameraError && sourceRef.current.lastFailureDetail ? (
            <AppText variant="caption" tone="secondary" align="center" selectable>
              {sourceRef.current.lastFailureDetail}
            </AppText>
          ) : null}
        </View>

        <View style={{ gap: space[2], marginTop: space[5] }}>
          <Button
            size="lg"
            variant="primary"
            icon={stats.running ? 'stop' : 'play'}
            title={stats.running ? t('glassesUi.wearer.stop') : t('glassesUi.wearer.start')}
            accessibilityLabel={stats.running ? t('glassesUi.wearer.stopA11y') : t('glassesUi.wearer.startA11y')}
            loading={busy}
            disabled={!canStart && !stats.running}
            onPress={() => void toggle()}
            style={styles.bigButton}
          />
          {stats.running ? (
            <Animated.View entering={FadeInDown.duration(motion.base)}>
              <Button variant="secondary" size="lg" icon="scan-outline" title={T.describe} onPress={describe} />
              {/* Push-to-talk: ask a question about what the camera sees (also: capture button short press). */}
              <Button
                variant="secondary"
                size="lg"
                icon="mic-outline"
                title={t('glassesUi.wearer.ask')}
                accessibilityLabel={t('glassesUi.wearer.askA11y')}
                onPress={() => void pushToTalk()}
                style={{ marginTop: space[2] }}
              />
            </Animated.View>
          ) : null}
          {startError ? (
            <AppText variant="callout" tone="danger" align="center" accessibilityLiveRegion="assertive">
              {startError}
            </AppText>
          ) : null}
        </View>
      </Card>

      {sceneText && !thinking ? (
        <Animated.View entering={FadeInDown.duration(motion.slow)} key={sceneText}>
          <Card padding={space[5]} radiusSize="xl" accessibilityLabel={sceneText}>
            <AppText variant="label" tone="tertiary">
              {t('glassesUi.wearer.scene')}
            </AppText>
            <AppText variant="title" style={{ marginTop: space[2] }} accessibilityLiveRegion="polite">
              {sceneText}
            </AppText>
          </Card>
        </Animated.View>
      ) : null}

      <Card variant="sunken" padding={space[4]}>
        <View style={styles.noteRow}>
          <Ionicons name="videocam-outline" size={22} color={d.color.text} />
          <View style={{ flex: 1, gap: space[1] }}>
            {/* Live: can this phone receive family calls right now? (IncomingCallWatcher) */}
            <StatusPill
              tone={callWatch.ok ? 'success' : callWatch.at ? 'warning' : 'neutral'}
              label={callWatch.ok ? t('glassesUi.wearer.callsReady') : callWatch.at ? t('glassesUi.wearer.callsProblem') : t('glassesUi.wearer.callsChecking')}
              live={callWatch.ok}
              size="sm"
            />
            <AppText variant="callout" tone="secondary">
              {callWatch.ok || !callWatch.error ? t('glassesUi.wearer.callNote') : callWatch.error}
            </AppText>
          </View>
        </View>
      </Card>

      <AppText variant="label" tone="tertiary" style={styles.section}>
        {t('glassesUi.wearer.settings')}
      </AppText>
      <Card padding={space[4]} radiusSize="xl">
        <AppText variant="callout" tone="secondary" style={{ marginBottom: space[2] }}>
          {t('glassesUi.wearer.language')}
        </AppText>
        <Segmented
          label={t('glassesUi.wearer.language')}
          options={LANGUAGES.map((l) => ({ value: l, label: SPEECH_LABELS[l] }))}
          value={settings.speech === 'ar' ? 'ar' : 'en'}
          onChange={(v) => void updateSettings({ speech: v })}
        />
        <View style={[styles.hair, { backgroundColor: d.color.hairline }]} />
        <ListRow
          icon="chatbubble-ellipses-outline"
          title={t('glassesUi.wearer.autoDescribe')}
          chevron={false}
          accessory={<Toggle label={t('glassesUi.wearer.autoDescribe')} value={stats.autoDescribe} onValueChange={(v) => controllerRef.current.setAutoDescribe(v)} />}
        />
        <View style={[styles.hair, { backgroundColor: d.color.hairline }]} />
        <ListRow
          icon="watch-outline"
          title={t('glassesUi.wearer.ringWatch')}
          chevron={false}
          accessory={<Toggle label={t('glassesUi.wearer.ringWatch')} value={settings.watchAlert} onValueChange={(v) => void updateSettings({ watchAlert: v })} />}
        />
        <View style={[styles.hair, { backgroundColor: d.color.hairline }]} />
        <ListRow
          icon="videocam-outline"
          title={t('glassesUi.wearer.autoVideo')}
          subtitle={t('glassesUi.wearer.autoVideoSub')}
          chevron={false}
          accessory={<Toggle label={t('glassesUi.wearer.autoVideo')} value={settings.autoVideo} onValueChange={(v) => void updateSettings({ autoVideo: v })} />}
        />
        <View style={[styles.hair, { backgroundColor: d.color.hairline }]} />
        <ListRow
          icon="mic-outline"
          title={t('glassesUi.wearer.handsFree')}
          subtitle={t('glassesUi.wearer.handsFreeSub')}
          chevron={false}
          accessory={<Toggle label={t('glassesUi.wearer.handsFree')} value={settings.handsFree} onValueChange={(v) => void updateSettings({ handsFree: v })} />}
        />
        <View style={[styles.hair, { backgroundColor: d.color.hairline }]} />
        <VoiceOutputRow t={t} glassesConnected={view.key === 'connected'} />
        <View style={[styles.hair, { backgroundColor: d.color.hairline }]} />
        <VoiceChoiceRow t={t} />
      </Card>

      <View style={[styles.disclaimer, { backgroundColor: d.color.warningSoft }]}>
        <Ionicons name="information-circle-outline" size={18} color={d.color.warning} />
        <AppText variant="caption" tone="warning" style={{ flex: 1 }}>
          {T.disclaimer}
        </AppText>
      </View>

      {__DEV__ ? (
        <AppText variant="caption" tone="tertiary">
          Camera {camera.session.toLowerCase()} · stream {camera.stream.toLowerCase()} · {camera.framesReceived} frames
          {camera.error ? ` · ${camera.error}` : ''}
          {stats.lastRoundTripMs !== null ? ` · analysis ${stats.lastRoundTripMs} ms` : ''}
          {stats.model ? ` · ${stats.model}` : ''}
        </AppText>
      ) : null}
    </View>
  );
}

// Compact glasses status: small art, pill, one line, and the fix when there is one.
function GlassesStrip({
  view,
  t,
  busy,
  onAction,
  onRefresh,
  refreshing,
}: {
  view: GlassesStatusView;
  t: Tr;
  busy: boolean;
  onAction: (a: NonNullable<GlassesStatusView['action']>) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const d = useDesign();
  useGlassesAnnouncements(view, t);
  const hint =
    view.key === 'connected'
      ? view.lowBattery
        ? t('glassesUi.lowBatteryHint')
        : view.warm
          ? t('glassesUi.warmHint')
          : ''
      : view.action === 'refresh' && view.linkReason
        ? linkReasonText(view.linkReason, t)
        : t(`glassesUi.state.${view.key}.hint`);
  const canRefresh = view.action !== 'refresh' && view.key !== 'simulated' && view.key !== 'no_meta_ai' && view.key !== 'not_connected';
  return (
    <Card padding={space[4]} radiusSize="xl">
      <View style={styles.stripRow}>
        <View style={[styles.stripArt, { backgroundColor: d.color.surfaceSunken }]}>
          <GlassesArt width={58} lit={view.key === 'connected'} dim={view.key !== 'connected'} />
        </View>
        <View style={{ flex: 1, gap: space[1] }}>
          <ConnectionPill view={view} t={t} size="sm" />
          {hint ? (
            <AppText variant="caption" tone="secondary" numberOfLines={3}>
              {hint}
            </AppText>
          ) : null}
        </View>
      </View>
      {view.action ? (
        <Button
          variant="secondary"
          title={t(`glassesUi.action.${view.action}`)}
          icon={view.action === 'install_meta_ai' || view.action === 'update' ? 'open-outline' : view.action === 'refresh' ? 'refresh' : 'link-outline'}
          loading={busy || (view.action === 'refresh' && refreshing)}
          onPress={() => onAction(view.action!)}
          style={{ marginTop: space[3] }}
        />
      ) : null}
      {canRefresh ? (
        <Button
          variant="ghost"
          icon="refresh"
          title={refreshing ? t('glassesUi.link.checking') : t('glassesUi.link.refresh')}
          accessibilityLabel={t('glassesUi.link.refreshA11y')}
          loading={refreshing}
          onPress={onRefresh}
          haptic={false}
          style={{ marginTop: space[2] }}
        />
      ) : null}
    </Card>
  );
}

// ---------------------------------------------------------------- family

function FamilyView({ navigation, t }: { navigation: any; t: Tr }) {
  const d = useDesign();
  const online = useOnline();
  const [list, setList] = useState<Watch[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [settingsFor, setSettingsFor] = useState<Watch | null>(null);
  const ownState = useGlassesState();
  const ownLink = useGlassesLink();
  const own = glassesStatusView(summarize(ownState), { simulated: isMockActive(), registrationError: ownState.registrationError, link: ownLink.view });

  const load = useCallback(() => {
    setFailed(false);
    setList(null);
    watches()
      .then(setList)
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  return (
    <View style={{ gap: space[4] }}>
      <AppText variant="body" tone="secondary">
        {t('glassesUi.family.lead')}
      </AppText>

      {failed ? (
        <Card radiusSize="xl">
          <ErrorState compact title={t('glassesUi.family.errorTitle')} body={t('glassesUi.family.errorBody')} onRetry={load} retryLabel={t('glassesUi.action.retry')} />
        </Card>
      ) : list === null ? (
        <>
          <SkeletonCard label={t('common.loading')} />
          <SkeletonCard label={t('common.loading')} />
        </>
      ) : list.length === 0 ? (
        <Card radiusSize="xl">
          <EmptyState compact icon="watch-outline" title={t('glassesUi.family.noneTitle')} body={t('glassesUi.family.noneBody')} />
        </Card>
      ) : (
        list.map((w, i) => {
          const name = w.name.trim();
          return (
            <Animated.View key={w.id} entering={FadeInDown.duration(motion.slow).delay(i * motion.stagger * 2)}>
              <Card padding={space[5]} radiusSize="xl" elevation="mid">
                <View style={styles.liveTop}>
                  <View style={[styles.liveArt, { backgroundColor: d.color.surfaceSunken }]}>
                    <GlassesArt width={70} lit />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="title" numberOfLines={1}>
                      {name}
                    </AppText>
                    <View style={styles.liveSub}>
                      <Ionicons name="radio-outline" size={15} color={d.color.textSecondary} />
                      <AppText variant="caption" tone="secondary">
                        {t('glassesUi.family.card')}
                      </AppText>
                    </View>
                  </View>
                </View>
                <Button
                  size="lg"
                  icon="videocam-outline"
                  title={t('glassesUi.family.open')}
                  accessibilityLabel={t('glassesUi.family.openA11y', { name })}
                  disabled={!online}
                  onPress={() => navigation.navigate('IncomingCallScreen', { outgoing: { watchId: w.id, name } })}
                  style={{ marginTop: space[5] }}
                />
                <Button
                  variant="ghost"
                  icon="settings-outline"
                  title={t('glassesUi.remote.open', { name })}
                  onPress={() => setSettingsFor({ id: w.id, name })}
                  style={{ marginTop: space[2] }}
                />
              </Card>
            </Animated.View>
          );
        })
      )}

      {!online ? (
        <AppText variant="callout" tone="warning" align="center" accessibilityLiveRegion="polite">
          {t('glassesUi.family.offline')}
        </AppText>
      ) : null}

      <View style={styles.privacy}>
        <Ionicons name="lock-closed-outline" size={15} color={d.color.textTertiary} />
        <AppText variant="caption" tone="tertiary" style={{ flex: 1 }}>
          {t('glassesUi.family.privacy')}
        </AppText>
      </View>

      <AppText variant="label" tone="tertiary" style={styles.section}>
        {t('glassesUi.family.ownTitle')}
      </AppText>
      <Card padding={space[2]} radiusSize="xl">
        <View style={{ paddingHorizontal: space[2] }}>
          <ListRow
            icon="notifications-outline"
            title={t('glassesUi.family.ownRow')}
            subtitle={t('glassesUi.family.ownRowSub')}
            onPress={() => navigation.navigate('GlassesScreen')}
          />
          <View style={{ paddingStart: 48, paddingBottom: space[2] }}>
            <ConnectionPill view={own} t={t} size="sm" />
          </View>
          <View style={[styles.hair, { backgroundColor: d.color.hairline }]} />
          <VoiceChoiceRow t={t} />
        </View>
      </Card>

      {settingsFor ? (
        <WearerSettingsSheet watchId={settingsFor.id} name={settingsFor.name} visible onClose={() => setSettingsFor(null)} t={t} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  roleLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], marginTop: space[8], paddingVertical: space[3], paddingHorizontal: space[4] },
  roleLinkText: { flexShrink: 1, textDecorationLine: 'underline' },
  section: { marginTop: space[2], marginStart: space[1] },

  preview: { height: 300, borderRadius: radius.lg, overflow: 'hidden' },
  previewTag: { position: 'absolute', top: space[3], left: space[3] },
  detection: { position: 'absolute', left: space[3], right: 104, bottom: space[3], flexDirection: 'row', alignItems: 'center', gap: space[2], padding: space[3], borderRadius: radius.md },
  miniOrb: { position: 'absolute', right: space[2], bottom: space[2] },
  orbArea: { alignItems: 'center', paddingTop: space[2] },
  orbText: { alignItems: 'center', gap: space[1], marginTop: space[3] },
  bigButton: { height: 68 },

  noteRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  hair: { height: StyleSheet.hairlineWidth, marginVertical: space[2] },
  disclaimer: { flexDirection: 'row', alignItems: 'center', gap: space[2], padding: space[3], borderRadius: radius.md },

  stripRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  stripArt: { width: 76, height: 76, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },

  liveTop: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  liveArt: { width: 88, height: 88, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center' },
  liveSub: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: space[1] },
});
