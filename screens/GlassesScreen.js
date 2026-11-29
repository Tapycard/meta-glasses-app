// "Your own glasses": connect your Meta glasses and hear Tapy watch alerts on them.
// Dark, monochrome, animated (see GLASSES_AUDIT.md). Same logic as before:
// registration via the Meta AI app, Glasses Mode switch, voice commands, zone alerts, device state,
// and the debug-only Mock Device Kit tools.
import { useState, useEffect } from "react";
import { View, StyleSheet, Alert, RefreshControl } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useNavigation } from "@react-navigation/native";
import { useLanguage } from "../context/LanguageContext";
import {
  useGlassesState,
  ensureBluetoothPermission,
  startRegistration,
  startUnregistration,
  isMockAvailable,
  isMockActive,
  mock,
} from "../modules/tapy-glasses";
import { summarize, canSpeakOnGlasses } from "../src/glasses/glassesState";
import { linkManager, useCheckGlassesOnFocus, useGlassesLink } from "../src/glasses/linkManager";
import { VoiceOutputRow } from "../src/glasses/VoiceOutputRow";
import { CaptureButtonRow } from "../src/glasses/CaptureButtonRow";
import Storage from "../utils/storage";
import { getAlarmDetails } from "../services/api";
import { getGlassesMode, setGlassesMode, simulateAlert } from "../src/glasses/glassesAlerts";
import { preloadEarcon } from "../src/glasses/speaker";
import { VoiceCard } from "../components/glasses/VoiceCard";
import { ZoneAlertsCard } from "../components/glasses/ZoneAlertsCard";
import { useDesign, space, radius, motion, darkTheme } from "../src/design/index.ts";
import { AppText, Button, Card, ErrorState, ListRow, Sheet, StatusPill, Toggle, Touchable } from "../src/design/components/index.ts";
import { ConnectCard, GlassesScaffold, glassesStatusView, openMetaAiStore } from "../src/design/glasses/index.ts";

// Simulated glasses controls, grouped; only rendered in debug / test builds.
const MOCK_GROUPS = [
  ["Setup", [["Enable mock", "enable"], ["Pair glasses", "pair"], ["Unpair", "unpair"], ["Disable mock", "disable"]]],
  ["Wear", [["Wear", "don"], ["Remove", "doff"], ["Fold", "fold"], ["Unfold", "unfold"]]],
  ["Power", [["Battery 15%", "battery", 15], ["Battery 80%", "battery", 80], ["Charging", "charging", 1], ["Not charging", "charging", 0]]],
  ["Heat", [["Overheat", "thermal", 4], ["Cool", "thermal", 1]]],
  ["Capture button", [["Short press", "capture", 0], ["Hold", "capture", 1], ["Double press", "capture", 2]]],
];

const ALERTS = [
  ["alert-circle-outline", "glasses.alertSos"],
  ["body-outline", "glasses.alertFall"],
  ["watch-outline", "glasses.alertRemoved"],
  ["exit-outline", "glasses.alertZone"],
  ["battery-dead-outline", "glasses.alertBattery"],
];

export const GlassesScreen = () => {
  const navigation = useNavigation();
  const { t } = useLanguage();
  const state = useGlassesState();
  const summary = summarize(state);
  // Connected = Bluetooth up AND the glasses session open (checked for real by Refresh).
  const link = useGlassesLink();
  useCheckGlassesOnFocus();
  // Stay connected in the background (Android keep-connected service, on by default).
  const [keepConnected, setKeepState] = useState(linkManager.keepsConnectedInBackground());
  const setKeepConnected = (on) => {
    setKeepState(on);
    void linkManager.setKeepInBackground(on);
  };
  const view = glassesStatusView(summary, { simulated: isMockActive(), registrationError: state.registrationError, link: link.view });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const showMock = isMockAvailable();
  const [alarmDump, setAlarmDump] = useState(null);
  const [glassesMode, setGlassesModeState] = useState(false);
  const [askDisconnect, setAskDisconnect] = useState(false);

  useEffect(() => {
    getGlassesMode().then(setGlassesModeState);
  }, []);

  const toggleGlassesMode = async (on) => {
    setGlassesModeState(on);
    await setGlassesMode(on);
    if (on) preloadEarcon();
  };

  const runSimulatedAlert = async (kind) => {
    const decision = await simulateAlert(kind);
    Alert.alert(
      `Simulated ${kind}`,
      decision?.speak ? "Spoken (on glasses, or the phone speaker if none are connected)" : `Phone only: ${decision?.reason ?? "no watch"}`
    );
  };

  // Debug only: shows the raw watch alarm flags the spoken-alert gate will read.
  // Resolves the selected watch the same way FunctionsTab does.
  const dumpAlarmState = async () => {
    let deviceImei = null;
    try {
      let userData = await Storage.getItem("loginUserData");
      if (typeof userData === "string") userData = JSON.parse(userData);
      const defaultUid = await Storage.getItem("defaultDevice");
      const devices = userData?.devices ?? [];
      const device = devices.find((d) => String(d.uid) === String(defaultUid)) ?? devices[0];
      deviceImei = device?.device_id ? String(device.device_id) : null;
      const details = await getAlarmDetails(deviceImei);
      console.log("GLASSES_ALARM_STATE", JSON.stringify(details));
      setAlarmDump(JSON.stringify(details, null, 1));
    } catch (error) {
      console.log("GLASSES_ALARM_STATE_ERROR", deviceImei, JSON.stringify(error));
      setAlarmDump(`error: ${JSON.stringify(error)}`);
    }
  };

  const isRegistered = summary.status === "connected" || summary.status === "registered_no_glasses";

  const handleAction = async (action) => {
    if (action === "install_meta_ai" || action === "update") return openMetaAiStore();
    if (action === "refresh") return void link.refresh();
    setBusy(true);
    setProblem(null);
    try {
      if (!(await ensureBluetoothPermission())) {
        setProblem(t("glassesUi.bluetoothNeeded"));
        return;
      }
      if (isMockActive()) await mock("disable"); // leave the phone-camera test mode
      await startRegistration();
    } catch (error) {
      setProblem(error?.message ?? String(error));
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setAskDisconnect(false);
    setBusy(true);
    try {
      await startUnregistration();
    } catch (error) {
      setProblem(error?.message ?? String(error));
    } finally {
      setBusy(false);
    }
  };

  const runMock = async (action, value) => {
    try {
      await mock(action, value);
    } catch (error) {
      Alert.alert("Mock", error?.message ?? String(error));
    }
  };

  // What Glasses Mode will actually do right now.
  const speaking = canSpeakOnGlasses(glassesMode, summary);
  const modeState = !glassesMode
    ? { text: t("glasses.modeOff"), tone: "neutral" }
    : speaking
      ? { text: t("glasses.modeSpeaking"), tone: "success" }
      : summary.status === "connected"
        ? { text: t("glasses.modeNotWorn"), tone: "warning" }
        : { text: t("glasses.modeNotConnected"), tone: "warning" };

  return (
    <GlassesScaffold
      title={t("glassesUi.title")}
      eyebrow={t("glassesUi.family.ownTitle")}
      onBack={() => navigation.goBack()}
      backLabel={t("common.back")}
      scrollProps={{
        refreshControl: (
          <RefreshControl refreshing={link.refreshing} onRefresh={() => void link.refresh()} tintColor={darkTheme.color.text} colors={[darkTheme.color.canvas]} progressBackgroundColor={darkTheme.color.text} />
        ),
      }}
    >
      <View style={{ gap: space[4] }}>
        <ConnectCard view={view} t={t} busy={busy} onAction={handleAction} heroSize={300} onRefresh={() => void link.refresh()} refreshing={link.refreshing} />
        {problem ? (
          <Card radiusSize="xl">
            <ErrorState compact title={t("glassesUi.state.error.label")} body={problem} onRetry={() => handleAction("connect")} retryLabel={t("glassesUi.action.retry")} />
          </Card>
        ) : null}

        {/* Spoken alerts (Glasses Mode) */}
        <Section title={t("glassesUi.settings.alertsTitle")} delay={0}>
          <Card padding={space[4]} radiusSize="xl">
            <View style={{ paddingHorizontal: space[1] }}>
              <ListRow
                icon="volume-high-outline"
                title={t("glasses.mode")}
                subtitle={t("glasses.modeHint")}
                chevron={false}
                accessory={<Toggle label={t("glasses.mode")} value={glassesMode} onValueChange={toggleGlassesMode} />}
              />
              <View style={{ marginTop: space[2] }}>
                <StatusPill tone={modeState.tone} label={modeState.text} live={speaking} size="sm" />
              </View>
              <AlertChips t={t} on={glassesMode} />
            </View>
          </Card>
        </Section>

        <Section title={t("glassesUi.settings.voiceTitle")} delay={1}>
          <VoiceCard enabled={glassesMode} />
        </Section>

        <Section title={t("glassesUi.settings.zonesTitle")} delay={2}>
          <ZoneAlertsCard enabled={glassesMode} />
        </Section>

        {/* The glasses themselves */}
        {isRegistered ? (
          <Section title={t("glassesUi.settings.deviceTitle")} delay={3}>
            <Card padding={space[2]} radiusSize="xl">
              <View style={{ paddingHorizontal: space[2] }}>
                {summary.device ? (
                  <ListRow icon="glasses-outline" title={summary.device.name} value={t(`glassesUi.state.${view.key}.label`)} chevron={false} />
                ) : null}
                <VoiceOutputRow t={t} glassesConnected={view.key === "connected"} />
                <CaptureButtonRow t={t} />
                <ListRow
                  icon="sync-outline"
                  title={t("glassesUi.link.keep")}
                  subtitle={t("glassesUi.link.keepSub")}
                  accessory={<Toggle label={t("glassesUi.link.keep")} value={keepConnected} onValueChange={setKeepConnected} />}
                />
                <ListRow
                  icon="settings-outline"
                  title={t("glassesUi.settings.openMetaAi")}
                  subtitle={t("glassesUi.settings.openMetaAiSub")}
                  onPress={openMetaAiStore}
                />
                <ListRow icon="unlink-outline" title={t("glassesUi.settings.disconnect")} destructive onPress={() => setAskDisconnect(true)} />
              </View>
            </Card>
          </Section>
        ) : null}

        <AppText variant="caption" tone="tertiary" style={{ marginStart: space[1] }}>
          {t("glasses.developerMode")}: {state.devMode ? t("glasses.on") : t("glasses.off")}
          {state.error ? `  ·  ${state.error}` : ""}
        </AppText>

        {showMock ? <DevTools t={t} runMock={runMock} runSimulatedAlert={runSimulatedAlert} dumpAlarmState={dumpAlarmState} alarmDump={alarmDump} /> : null}
      </View>

      <Sheet visible={askDisconnect} onClose={() => setAskDisconnect(false)} title={t("glasses.disconnectTitle")} closeLabel={t("common.close")}>
        <View style={{ gap: space[4] }}>
          <AppText variant="body" tone="secondary">
            {t("glassesUi.settings.disconnectBody")}
          </AppText>
          <Button variant="danger" icon="unlink-outline" title={t("glassesUi.settings.disconnect")} onPress={disconnect} />
          <Button variant="ghost" title={t("common.cancel")} onPress={() => setAskDisconnect(false)} haptic={false} />
        </View>
      </Sheet>
    </GlassesScaffold>
  );
};

function Section({ title, children, delay }) {
  return (
    <Animated.View entering={FadeInDown.duration(motion.slow).delay(120 + delay * motion.stagger * 2)} style={{ gap: space[2] }}>
      <AppText variant="label" tone="tertiary" style={{ marginStart: space[1], marginTop: space[2] }} accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </Animated.View>
  );
}

function AlertChips({ t, on }) {
  const d = useDesign();
  return (
    <View style={[styles.chips, !on && { opacity: 0.45 }]}>
      {ALERTS.map(([icon, key]) => (
        <View key={key} style={[styles.chip, { backgroundColor: d.color.surfaceSunken }]}>
          <Ionicons name={icon} size={15} color={d.color.text} />
          <AppText variant="caption" style={{ paddingTop: 2 }}>
            {t(key)}
          </AppText>
        </View>
      ))}
    </View>
  );
}

function DevTools({ t, runMock, runSimulatedAlert, dumpAlarmState, alarmDump }) {
  const d = useDesign();
  const [open, setOpen] = useState(false);
  const turn = useSharedValue(0);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }));
  const toggle = () => {
    Haptics.selectionAsync().catch(() => {});
    turn.value = withTiming(open ? 0 : 1, { duration: motion.base });
    setOpen(!open);
  };
  const Chip = ({ label, onPress }) => (
    <Touchable onPress={onPress} style={[styles.devButton, { backgroundColor: d.color.surfaceSunken }]} accessibilityLabel={label}>
      <AppText variant="caption" style={{ paddingTop: 2 }}>
        {label}
      </AppText>
    </Touchable>
  );
  return (
    <Card variant="sunken" padding={space[4]} radiusSize="lg" style={[styles.dev, { borderColor: d.color.border }]}>
      <Touchable onPress={toggle} scaleTo={0.99} style={styles.devHeader} accessibilityState={{ expanded: open }} accessibilityLabel={`${t("glassesUi.settings.devTools")} · Mock Device Kit`}>
        <Ionicons name="construct-outline" size={18} color={d.color.textSecondary} />
        <AppText variant="callout" tone="secondary" style={{ flex: 1, paddingTop: 2 }}>
          {t("glassesUi.settings.devTools")} · Mock Device Kit
        </AppText>
        <Animated.View style={chevron}>
          <Ionicons name="chevron-down" size={18} color={d.color.textSecondary} />
        </Animated.View>
      </Touchable>
      {open ? (
        <Animated.View entering={FadeInDown.duration(motion.base)}>
          {MOCK_GROUPS.map(([group, actions]) => (
            <View key={group} style={styles.devGroup}>
              <AppText variant="label" tone="tertiary">
                {group}
              </AppText>
              <View style={styles.devButtons}>
                {actions.map(([label, action, value]) => (
                  <Chip key={label} label={label} onPress={() => runMock(action, value)} />
                ))}
              </View>
            </View>
          ))}
          <View style={styles.devGroup}>
            <AppText variant="label" tone="tertiary">
              Alerts
            </AppText>
            <View style={styles.devButtons}>
              {["SOS", "FALL", "REMOVED", "VITALS_HIGH", "ZONE_EXIT", "BATTERY_LOW"].map((kind) => (
                <Chip
                  key={kind}
                  label={`Speak ${{ VITALS_HIGH: "VITALS", ZONE_EXIT: "ZONE EXIT", BATTERY_LOW: "LOW BATTERY" }[kind] ?? kind}`}
                  onPress={() => runSimulatedAlert(kind)}
                />
              ))}
              <Chip label="Watch alarm state" onPress={dumpAlarmState} />
            </View>
          </View>
          {alarmDump ? (
            <AppText selectable variant="caption" tone="tertiary" style={{ marginTop: space[3], fontFamily: "monospace" }}>
              {alarmDump}
            </AppText>
          ) : null}
        </Animated.View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2], marginTop: space[3], marginBottom: space[1] },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 7, paddingHorizontal: space[3], borderRadius: radius.pill },
  dev: { borderWidth: StyleSheet.hairlineWidth, borderStyle: "dashed" },
  devHeader: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 36 },
  devGroup: { marginTop: space[4], gap: space[2] },
  devButtons: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  devButton: { paddingVertical: 8, paddingHorizontal: space[3], borderRadius: radius.sm + 2 },
});
