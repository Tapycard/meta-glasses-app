import { useState, useEffect, useRef, useCallback } from "react";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Animated,
  Easing,
  StatusBar,
} from "react-native";
import { MaterialCommunityIcons, Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import moment from "moment";
import { useLanguage } from "../../context/LanguageContext";
import { getMedicalDataByDevice, getMedicalDataByCategory } from "../../services/api";
import Storage from "../../utils/storage";
import { UI } from "../../styles/ui";
import { FadeInView, PressableScale, useLoop } from "../../components/motion";
import { formatDateTime, METRICS, WELLNESS, statusOf, STATUS_STYLE } from "../../utils/healthMetrics";

const VITALS = ["heart", "oxygen", "blood", "temperature"];
const SPARK_BARS = 12;
const SPARK_HEIGHT = 30;

// ---------- small animated pieces ----------

// Last readings as small bars that grow in one after another
function MiniBars({ values, color, active }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 700,
      delay: 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [anim, values]);

  const lo = values.length ? Math.min(...values) : 0;
  const hi = values.length ? Math.max(...values) : 1;
  const bars = values.length
    ? values.slice(-SPARK_BARS).map((v) => 6 + ((v - lo) / (hi - lo || 1)) * (SPARK_HEIGHT - 6))
    : Array.from({ length: SPARK_BARS }, () => 6);

  return (
    <View style={styles.spark}>
      {bars.map((h, i) => (
        <Animated.View
          key={i}
          style={[
            styles.sparkBar,
            {
              height: h,
              backgroundColor: active ? color : UI.line,
              opacity: active ? (i === bars.length - 1 ? 1 : 0.35) : 1,
              transform: [{ scaleY: anim }],
            },
          ]}
        />
      ))}
    </View>
  );
}

// Animated fill bar for wellness scores (0-100)
function ScoreBar({ value, color, delay }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: Math.max(0, Math.min(value || 0, 100)),
      duration: 900,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [anim, value, delay]);

  return (
    <View style={styles.scoreTrack}>
      <Animated.View
        style={[
          styles.scoreFill,
          {
            backgroundColor: color,
            width: anim.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"] }),
          },
        ]}
      />
    </View>
  );
}

// ---------- screen ----------

export const HealthTab = () => {
  const { t, isRTL } = useLanguage();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  const [latest, setLatest] = useState(null);
  const [series, setSeries] = useState({});
  const [emotions, setEmotions] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [noDevice, setNoDevice] = useState(false);

  const load = useCallback(async () => {
    try {
      const deviceId = await Storage.getDeviceId();
      if (!deviceId) {
        setNoDevice(true);
        return;
      }
      setNoDevice(false);
      const id = String(deviceId);
      const from = formatDateTime(moment().subtract(24, "hours").toDate());
      const to = formatDateTime(new Date());

      const [latestRes, ...rest] = await Promise.allSettled([
        getMedicalDataByDevice(id),
        ...VITALS.map((k) => getMedicalDataByCategory(id, METRICS[k].category, from, to)),
        getMedicalDataByCategory(id, "emotions", from, to),
      ]);

      // Missing data is a normal state (e.g. a new watch), not an error
      const ok = (r) => r.status === "fulfilled" && r.value?.status_code === 200;
      setLatest(ok(latestRes) ? latestRes.value.data : null);

      const next = {};
      VITALS.forEach((k, i) => {
        const r = rest[i];
        const rows = ok(r) && Array.isArray(r.value.data) ? r.value.data : [];
        next[k] = rows
          .filter((x) => x.created_at)
          .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
          .map((x) => METRICS[k].read(x))
          .filter((v) => !isNaN(v));
      });
      setSeries(next);

      const emo = rest[VITALS.length];
      setEmotions(ok(emo) && emo.value.data && !Array.isArray(emo.value.data) ? emo.value.data : {});
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  // ---------- derived ----------
  const statuses = VITALS.map((k) => statusOf(k, METRICS[k].latest(latest))).filter(Boolean);
  const attention = statuses.filter((s) => s !== "normal").length;
  const lastSync = VITALS.map((k) => METRICS[k].at(latest))
    .filter(Boolean)
    .sort((a, b) => new Date(b) - new Date(a))[0];

  const summaryTitle = loading
    ? t("health.retrievingData")
    : !statuses.length
    ? t("health.noReadingsYet")
    : attention === 0
    ? t("health.allNormal")
    : t("health.needAttention", { count: attention });
  const summaryTone = !statuses.length ? UI.faint : attention === 0 ? UI.care : UI.danger;

  const latestScore = (key) => {
    const rows = (emotions?.[key] || []).filter((r) => r.Time);
    if (!rows.length) return null;
    const last = [...rows].sort((a, b) => new Date(b.Time) - new Date(a.Time))[0];
    return Math.round(Number(last.Value) || 0);
  };

  // ---------- animation ----------
  const spin = useLoop(16000);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const heartbeat = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const beat = Animated.loop(
      Animated.sequence([
        Animated.timing(heartbeat, { toValue: 1.2, duration: 140, useNativeDriver: true }),
        Animated.timing(heartbeat, { toValue: 1, duration: 140, useNativeDriver: true }),
        Animated.timing(heartbeat, { toValue: 1.12, duration: 120, useNativeDriver: true }),
        Animated.timing(heartbeat, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.delay(1100),
      ])
    );
    beat.start();
    return () => beat.stop();
  }, [heartbeat]);
  const shimmer = useLoop(1200, loading);
  const shimmerStyle = {
    opacity: shimmer.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.4, 1, 0.4] }),
  };

  const unitOf = (m) => (m.unit === "bpm" ? t("health.bpm") : m.unit);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      {/* Top bar */}
      <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
        {navigation.canGoBack() ? (
          <PressableScale onPress={() => navigation.goBack()} style={styles.iconButton} accessibilityLabel="Back">
            <Ionicons name={isRTL ? "arrow-forward" : "arrow-back"} size={22} color={UI.ink} />
          </PressableScale>
        ) : (
          <View style={styles.iconButton} />
        )}
        <Text style={styles.topTitle}>{t("health.title")}</Text>
        <PressableScale onPress={onRefresh} style={styles.iconButton} accessibilityLabel="Refresh">
          <Ionicons name="refresh" size={20} color={UI.ink} />
        </PressableScale>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={UI.care} colors={[UI.care]} />}
      >
        {/* Summary */}
        <FadeInView style={styles.summary}>
          <View style={styles.summaryBadge}>
            <Animated.View style={{ transform: [{ rotate }] }}>
              <MaterialCommunityIcons name="decagram" size={72} color={summaryTone} />
            </Animated.View>
            <Animated.View style={[styles.summaryIcon, { transform: [{ scale: heartbeat }] }]}>
              <Ionicons name="heart" size={26} color={UI.bg} />
            </Animated.View>
          </View>
          <View style={styles.summaryText}>
            <Text style={styles.summaryKicker}>{t("health.todaySummary")}</Text>
            <Text style={styles.summaryTitle}>{noDevice ? t("health.noDeviceConnected") : summaryTitle}</Text>
            <Text style={styles.summarySub}>
              {lastSync ? t("health.lastSynced", { time: moment(lastSync).fromNow() }) : t("health.waitingForWatch")}
            </Text>
          </View>
        </FadeInView>

        {/* Vitals */}
        <FadeInView delay={80}>
          <Text style={styles.sectionTitle}>{t("health.vitals")}</Text>
        </FadeInView>

        {VITALS.map((key, i) => {
          const m = METRICS[key];
          const value = m.latest(latest);
          const at = m.at(latest);
          const status = statusOf(key, value);
          const values = series[key] || [];
          return (
            <FadeInView key={key} delay={120 + i * 80}>
              <PressableScale
                onPress={() => navigation.navigate("VitalDetail", { metric: key })}
                scaleTo={0.98}
                style={styles.vitalCard}
                accessibilityLabel={`${t(m.label)} ${value ?? ""}`}
              >
                <View style={styles.vitalHead}>
                  <View style={[styles.vitalIcon, { backgroundColor: m.tone.bg }]}>
                    <Animated.View style={key === "heart" ? { transform: [{ scale: heartbeat }] } : null}>
                      <MaterialCommunityIcons name={m.icon} size={22} color={m.tone.fg} />
                    </Animated.View>
                  </View>
                  <View style={styles.vitalNameBox}>
                    <Text style={styles.vitalName} numberOfLines={1}>
                      {t(m.label)}
                    </Text>
                    <Text style={styles.vitalTime} numberOfLines={1}>
                      {at ? moment(at).fromNow() : t("health.noReadingsYet")}
                    </Text>
                  </View>
                  <Ionicons name={isRTL ? "chevron-back" : "chevron-forward"} size={18} color={UI.faint} />
                </View>

                <View style={styles.vitalBody}>
                  <View style={styles.vitalValueBox}>
                    {loading ? (
                      <Animated.View style={[styles.skeletonValue, shimmerStyle]} />
                    ) : (
                      <View style={styles.valueRow}>
                        <Text style={styles.vitalValue}>{value ?? "--"}</Text>
                        {value != null && m.unit ? <Text style={styles.vitalUnit}>{unitOf(m)}</Text> : null}
                      </View>
                    )}
                    {status ? (
                      <View style={[styles.statusPill, { backgroundColor: STATUS_STYLE[status].bg }]}>
                        <View style={[styles.statusDot, { backgroundColor: STATUS_STYLE[status].fg }]} />
                        <Text style={[styles.statusText, { color: STATUS_STYLE[status].fg }]}>
                          {t(`health.status.${status}`)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.sparkBox}>
                    <MiniBars values={values} color={m.tone.fg} active={values.length > 0} />
                    <Text style={styles.sparkLabel}>{t("health.last24h")}</Text>
                  </View>
                </View>
              </PressableScale>
            </FadeInView>
          );
        })}

        {/* Wellness */}
        <FadeInView delay={480}>
          <Text style={styles.sectionTitle}>{t("health.wellnessSnapshot")}</Text>
        </FadeInView>
        <FadeInView delay={520} style={styles.wellnessCard}>
          {WELLNESS.map((w, i) => {
            const score = latestScore(w.key);
            return (
              <View key={w.key} style={[styles.wellRow, i < WELLNESS.length - 1 && styles.wellDivider]}>
                <View style={styles.wellHead}>
                  <View style={[styles.wellDot, { backgroundColor: w.color }]} />
                  <Text style={styles.wellLabel}>{t(w.label)}</Text>
                  <Text style={styles.wellValue}>{score != null ? `${score}%` : "--"}</Text>
                </View>
                <ScoreBar value={score} color={w.color} delay={560 + i * 90} />
              </View>
            );
          })}
        </FadeInView>

        <View style={styles.disclaimer}>
          <Ionicons name="information-circle-outline" size={15} color={UI.muted} />
          <Text style={styles.disclaimerText}>{t("health.notMedicalUse")}</Text>
        </View>
      </ScrollView>
    </View>
  );
};

const CARD_BG = "#FAFAF8";

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F2F2F0",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingBottom: 6,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  topTitle: {
    fontFamily: "Tajawal-Bold",
    fontSize: 18,
    color: UI.ink,
  },
  content: {
    paddingHorizontal: 16,
  },

  // Summary
  summary: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderRadius: 26,
    backgroundColor: CARD_BG,
  },
  summaryBadge: {
    width: 76,
    height: 76,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryIcon: {
    position: "absolute",
  },
  summaryText: {
    flex: 1,
    marginStart: 14,
  },
  summaryKicker: {
    fontFamily: "Tajawal-Medium",
    fontSize: 12.5,
    color: UI.muted,
    textAlign: "left",
  },
  summaryTitle: {
    fontFamily: "Tajawal-Bold",
    fontSize: 19,
    lineHeight: 24,
    color: UI.ink,
    textAlign: "left",
  },
  summarySub: {
    marginTop: 2,
    fontFamily: "Tajawal-Regular",
    fontSize: 12.5,
    color: UI.muted,
    textAlign: "left",
  },
  sectionTitle: {
    marginTop: 22,
    marginBottom: 10,
    marginStart: 4,
    fontFamily: "Tajawal-Bold",
    fontSize: 17,
    color: UI.ink,
    textAlign: "left",
  },

  // Vital cards
  vitalCard: {
    marginBottom: 10,
    padding: 16,
    borderRadius: 24,
    backgroundColor: CARD_BG,
  },
  vitalHead: {
    flexDirection: "row",
    alignItems: "center",
  },
  vitalIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  vitalNameBox: {
    flex: 1,
    marginHorizontal: 12,
  },
  vitalName: {
    fontFamily: "Tajawal-Bold",
    fontSize: 15.5,
    color: UI.ink,
    textAlign: "left",
  },
  vitalTime: {
    fontFamily: "Tajawal-Regular",
    fontSize: 12,
    color: UI.muted,
    textAlign: "left",
  },
  vitalBody: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginTop: 12,
  },
  vitalValueBox: {
    flex: 1,
  },
  valueRow: {
    flexDirection: "row",
    alignItems: "baseline",
  },
  vitalValue: {
    fontFamily: "Tajawal-Bold",
    fontSize: 30,
    lineHeight: 36,
    color: UI.ink,
  },
  vitalUnit: {
    marginStart: 5,
    fontFamily: "Tajawal-Medium",
    fontSize: 14,
    color: UI.muted,
  },
  skeletonValue: {
    width: 90,
    height: 30,
    borderRadius: 9,
    backgroundColor: "#ECECEA",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginEnd: 5,
  },
  statusText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 11,
  },
  sparkBox: {
    alignItems: "flex-end",
  },
  spark: {
    flexDirection: "row",
    alignItems: "flex-end",
    height: SPARK_HEIGHT,
    gap: 3,
  },
  sparkBar: {
    width: 5,
    borderRadius: 3,
  },
  sparkLabel: {
    marginTop: 4,
    fontFamily: "Tajawal-Regular",
    fontSize: 10.5,
    color: UI.faint,
  },

  // Wellness
  wellnessCard: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 24,
    backgroundColor: CARD_BG,
  },
  wellRow: {
    paddingVertical: 12,
  },
  wellDivider: {
    borderBottomWidth: 1,
    borderBottomColor: "#ECECEA",
  },
  wellHead: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  wellDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginEnd: 8,
  },
  wellLabel: {
    flex: 1,
    fontFamily: "Tajawal-Medium",
    fontSize: 14,
    color: UI.inkSoft,
    textAlign: "left",
  },
  wellValue: {
    fontFamily: "Tajawal-Bold",
    fontSize: 15,
    color: UI.ink,
  },
  scoreTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "#ECECEA",
    overflow: "hidden",
  },
  scoreFill: {
    height: "100%",
    borderRadius: 4,
  },
  disclaimer: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: 16,
    paddingHorizontal: 6,
  },
  disclaimerText: {
    flex: 1,
    marginStart: 6,
    fontFamily: "Tajawal-Regular",
    fontSize: 11.5,
    lineHeight: 16,
    color: UI.muted,
    textAlign: "left",
  },
});
