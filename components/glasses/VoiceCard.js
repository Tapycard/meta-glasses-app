import { useEffect, useRef, useState } from "react";
import { View, TextInput, StyleSheet, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Animated, { FadeIn } from "react-native-reanimated";
import { useLanguage } from "../../context/LanguageContext";
import { watches as accountWatches } from "../../src/glasses/glassesAlerts";
import { runVoiceSession, stopVoiceSession, voiceReady } from "../../src/glasses/voice/voiceSession";
import { downloadLanguage, recognizerInfo } from "../../src/glasses/voice/listener";
import { EMPTY_PROFILE, isValidPhone, loadProfiles, saveProfile } from "../../src/glasses/voice/watchProfiles";
import { useDesign, space, radius, motion } from "../../src/design/index.ts";
import { AppText, Button, Card, StatusPill } from "../../src/design/components/index.ts";
import { VoiceOrb } from "../../src/design/glasses/index.ts";

// Voice commands: Talk in English or Arabic, see what was heard and said, and set the names
// (English + Arabic) and number each watch answers to. Names/number stay on this phone.
export function VoiceCard({ enabled }) {
  const { t } = useLanguage();
  const d = useDesign();
  const [session, setSession] = useState(null); // { language, phase, heard, said, error }
  const [watchList, setWatchList] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [drafts, setDrafts] = useState({});
  const [saved, setSaved] = useState(null);
  const [info, setInfo] = useState(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    (async () => {
      const [list, stored, rec] = await Promise.all([accountWatches(), loadProfiles(), recognizerInfo().catch(() => null)]);
      if (!mounted.current) return;
      setWatchList(list);
      setProfiles(stored);
      setDrafts(Object.fromEntries(list.map((w) => [w.id, { ...EMPTY_PROFILE, nameEn: w.name, ...stored[w.id] }])));
      setInfo(rec);
    })();
    return () => {
      mounted.current = false;
      stopVoiceSession();
    };
  }, []);

  const talk = async (language) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const ready = await voiceReady();
    if (!ready.ok) {
      Alert.alert(t("glasses.voiceErrorTitle"), t("glasses.voiceNeedMode"));
      return;
    }
    setSession({ language, phase: "starting", heard: null, said: null, error: null });
    runVoiceSession({
      language,
      allowNetwork: false,
      onEvent: (event) => {
        if (!mounted.current) return;
        setSession((s) => {
          const cur = s ?? { language, heard: null, said: null, error: null };
          switch (event.type) {
            case "listening":
              return { ...cur, phase: "listening" };
            case "heard":
              return { ...cur, phase: "thinking", heard: event.text };
            case "silence":
              return { ...cur, phase: "thinking", heard: "…" };
            case "said":
              return { ...cur, phase: "speaking", said: event.text };
            case "error":
              return { ...cur, error: event };
            case "ended":
              return { ...cur, phase: "ended" };
            default:
              return cur;
          }
        });
      },
    });
  };

  const stop = () => {
    stopVoiceSession();
    setSession((s) => (s ? { ...s, phase: "ended" } : s));
  };

  const download = async (language) => {
    const status = await downloadLanguage(language);
    Alert.alert(t("glasses.voiceErrorTitle"), status === "no_on_device" ? t("glasses.voiceNoOnDevice") : status);
    setInfo(await recognizerInfo().catch(() => info));
  };

  const save = async (watchId) => {
    const draft = drafts[watchId];
    if (draft.phone && !isValidPhone(draft.phone)) {
      Alert.alert(t("glasses.voiceErrorTitle"), t("editDevice.invalidPhoneNumber"));
      return;
    }
    setProfiles(await saveProfile(watchId, draft));
    setSaved(watchId);
    setTimeout(() => mounted.current && setSaved(null), 1500);
  };

  const active = session && session.phase !== "ended";
  const missingLanguage = session?.error?.reason === "language_not_installed" ? session.language : null;
  const orbState = !active
    ? "idle"
    : session.phase === "listening"
      ? "watching"
      : session.phase === "speaking"
        ? "speaking"
        : "thinking";

  return (
    <Card padding={space[5]} radiusSize="xl" style={!enabled ? { opacity: 0.55 } : undefined}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: d.color.surfaceSunken }]}>
          <Ionicons name="mic-outline" size={22} color={d.color.text} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong">{t("glasses.voiceTitle")}</AppText>
          <AppText variant="caption" tone="secondary">
            {t("glasses.voiceHint")}
          </AppText>
        </View>
      </View>

      {active ? (
        <Animated.View entering={FadeIn.duration(motion.base)} style={styles.orb}>
          <VoiceOrb state={orbState} size={132} />
        </Animated.View>
      ) : null}

      <View style={styles.talkRow}>
        {["en", "ar"].map((language) => {
          const mine = active && session.language === language;
          return (
            <View key={language} style={{ flex: 1 }}>
              <Button
                variant={mine ? "primary" : "secondary"}
                icon={mine ? "stop" : "mic-outline"}
                title={mine ? t("glasses.voiceStop") : language === "en" ? t("glasses.talkEn") : t("glasses.talkAr")}
                accessibilityLabel={language === "en" ? t("glasses.talkEn") : t("glasses.talkAr")}
                disabled={!enabled || (active && !mine)}
                onPress={() => (active ? stop() : talk(language))}
              />
            </View>
          );
        })}
      </View>

      {info ? (
        <AppText variant="caption" tone="tertiary" style={{ marginTop: space[2] }}>
          {t("glasses.voiceOnDevice")}: {info.onDevice ? "✓" : "✗"}
        </AppText>
      ) : null}

      {session ? (
        <View style={[styles.transcript, { backgroundColor: d.color.surfaceSunken }]} accessibilityLiveRegion="polite">
          {session.phase === "listening" ? (
            <StatusPill tone="success" label={t("glasses.voiceListening")} live size="sm" />
          ) : null}
          {session.heard ? (
            <AppText variant="callout">
              <AppText variant="callout" tone="secondary">{t("glasses.voiceHeard")}: </AppText>
              {session.heard}
            </AppText>
          ) : null}
          {session.said ? (
            <AppText variant="callout">
              <AppText variant="callout" tone="secondary">{t("glasses.voiceSaid")}: </AppText>
              {session.said}
            </AppText>
          ) : null}
          {missingLanguage && info && !info.onDevice ? (
            <AppText variant="callout" tone="warning">{t("glasses.voiceNoOnDevice")}</AppText>
          ) : missingLanguage ? (
            <View style={{ gap: space[2] }}>
              <AppText variant="callout" tone="warning">{t("glasses.voiceLangMissing")}</AppText>
              <Button variant="secondary" fullWidth={false} title={t("glasses.voiceDownload")} onPress={() => download(missingLanguage)} />
            </View>
          ) : session.error ? (
            <AppText variant="callout" tone="danger">{session.error.message}</AppText>
          ) : null}
        </View>
      ) : null}

      <View style={[styles.hair, { backgroundColor: d.color.hairline }]} />
      <AppText variant="bodyStrong">{t("glasses.voiceNamesTitle")}</AppText>
      <AppText variant="caption" tone="secondary" style={{ marginTop: 2 }}>
        {t("glasses.voiceNamesHint")}
      </AppText>
      {watchList.map((w) => {
        const dr = drafts[w.id] ?? EMPTY_PROFILE;
        const set = (key) => (value) => setDrafts((all) => ({ ...all, [w.id]: { ...dr, [key]: value } }));
        const input = [styles.input, { backgroundColor: d.color.surfaceSunken, color: d.color.text, borderColor: d.color.border }];
        return (
          <View key={w.id} style={styles.watch}>
            <AppText variant="callout" tone="secondary">{w.name}</AppText>
            <TextInput style={input} value={dr.nameEn} onChangeText={set("nameEn")} placeholder={t("glasses.voiceNameEn")} placeholderTextColor={d.color.textTertiary} autoCapitalize="words" accessibilityLabel={t("glasses.voiceNameEn")} />
            <TextInput style={[input, styles.rtl]} value={dr.nameAr} onChangeText={set("nameAr")} placeholder={t("glasses.voiceNameAr")} placeholderTextColor={d.color.textTertiary} accessibilityLabel={t("glasses.voiceNameAr")} />
            <TextInput style={input} value={dr.phone} onChangeText={set("phone")} placeholder={`${t("glasses.voicePhone")} (+971…)`} placeholderTextColor={d.color.textTertiary} keyboardType="phone-pad" accessibilityLabel={t("glasses.voicePhone")} />
            <Button
              variant={saved === w.id ? "secondary" : "primary"}
              icon={saved === w.id ? "checkmark" : undefined}
              title={saved === w.id ? t("glasses.voiceSaved") : t("glasses.voiceSave")}
              onPress={() => save(w.id)}
            />
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: space[3], marginBottom: space[4] },
  icon: { width: 44, height: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  orb: { alignItems: "center", marginBottom: space[3] },
  talkRow: { flexDirection: "row", gap: space[2] },
  transcript: { marginTop: space[3], padding: space[3], borderRadius: radius.md, gap: space[2] },
  hair: { height: StyleSheet.hairlineWidth, marginVertical: space[5] },
  watch: { marginTop: space[4], gap: space[2] },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space[3],
    minHeight: 48,
    fontSize: 16,
    fontFamily: "Tajawal-Medium",
    textAlign: "left",
  },
  rtl: { textAlign: "right", writingDirection: "rtl" },
});
