import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Animated,
  Easing,
  ActivityIndicator,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { MaterialCommunityIcons, Ionicons } from "@expo/vector-icons";
import Svg, { Circle } from "react-native-svg";
import moment from "moment";
import { SharedHeader } from "../../components/SharedHeader";
import { useLanguage } from "../../context/LanguageContext";
import { getTrackHistoryByDevice } from "../../services/api";
import Storage from "../../utils/storage";
import { UI } from "../../styles/ui";
import { FadeInView, PressableScale } from "../../components/motion";
import { formatDateTime } from "../../utils/healthMetrics";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const STEP_GOAL = 10000;
const RING_SIZE = 210;
const RING_STROKE = 16;
const RADIUS = (RING_SIZE - RING_STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const BAR_HEIGHT = 150;

const ACCENT = "#0E9384";
const ACCENT_SOFT = "#E6F6F4";

const PERIODS = [
  { key: "week", days: 7, label: "activity.week" },
  { key: "month", days: 30, label: "activity.month" },
];

// The watch reports a running total for the day on each record,
// so a day's value is the highest reading recorded that day.
const dailyTotals = (rows, days) => {
  const byDay = {};
  rows.forEach((r) => {
    const day = moment(r.created_at).format("YYYY-MM-DD");
    const cur = byDay[day] || { steps: 0, distance: 0, calorie: 0 };
    byDay[day] = {
      steps: Math.max(cur.steps, Number(r.steps) || 0),
      distance: Math.max(cur.distance, Number(r.distance) || 0),
      calorie: Math.max(cur.calorie, Number(r.calorie) || 0),
    };
  });
  return Array.from({ length: days }, (_, i) => {
    const d = moment().startOf("day").subtract(days - 1 - i, "days");
    const key = d.format("YYYY-MM-DD");
    return { date: d, key, ...(byDay[key] || { steps: 0, distance: 0, calorie: 0 }) };
  });
};

// ---------- animated pieces ----------

function useCountUp(target, duration = 1000) {
  const anim = useRef(new Animated.Value(0)).current;
  const [value, setValue] = useState(0);
  useEffect(() => {
    const id = anim.addListener(({ value: v }) => setValue(Math.round(v)));
    Animated.timing(anim, { toValue: target, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => anim.removeListener(id);
  }, [target, duration, anim]);
  return value;
}

function GoalRing({ progress }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: Math.min(progress, 1),
      duration: 1200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [progress, anim]);

  return (
    <Svg width={RING_SIZE} height={RING_SIZE} style={{ transform: [{ rotate: "-90deg" }] }}>
      <Circle cx={RING_SIZE / 2} cy={RING_SIZE / 2} r={RADIUS} stroke={ACCENT_SOFT} strokeWidth={RING_STROKE} fill="none" />
      <AnimatedCircle
        cx={RING_SIZE / 2}
        cy={RING_SIZE / 2}
        r={RADIUS}
        stroke={ACCENT}
        strokeWidth={RING_STROKE}
        strokeLinecap="round"
        fill="none"
        strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
        strokeDashoffset={anim.interpolate({ inputRange: [0, 1], outputRange: [CIRCUMFERENCE, 0] })}
      />
    </Svg>
  );
}

function Bar({ height, highlight, reached, delay }) {
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    grow.setValue(0);
    Animated.timing(grow, { toValue: 1, duration: 600, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [grow, delay, height]);
  return (
    <View style={styles.barTrack}>
      <Animated.View
        style={[
          styles.bar,
          {
            height: Math.max(height, 4),
            backgroundColor: highlight ? ACCENT : reached ? "#5FC4B8" : "#CDEBE7",
            transform: [{ translateY: grow.interpolate({ inputRange: [0, 1], outputRange: [Math.max(height, 4), 0] }) }],
          },
        ]}
      />
    </View>
  );
}

// ---------- screen ----------

export const ActivityTab = () => {
  const { t, isRTL } = useLanguage();
  const [rows, setRows] = useState([]);
  const [period, setPeriod] = useState("week");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [noDevice, setNoDevice] = useState(false);

  const load = useCallback(async () => {
    try {
      const deviceId = await Storage.getDeviceId();
      if (!deviceId) {
        setNoDevice(true);
        setRows([]);
        return;
      }
      setNoDevice(false);
      const from = moment().startOf("day").subtract(29, "days").toDate();
      const res = await getTrackHistoryByDevice(String(deviceId), formatDateTime(from), formatDateTime(new Date()));
      const data = Array.isArray(res?.data) ? res.data : [];
      setRows(data.filter((r) => r.created_at && (!r.device_id || String(r.device_id) === String(deviceId))));
    } catch (e) {
      setRows([]);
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

  const days = PERIODS.find((p) => p.key === period).days;
  const series = useMemo(() => dailyTotals(rows, days), [rows, days]);
  const today = useMemo(() => dailyTotals(rows, 1)[0], [rows]);

  const total = series.reduce((a, d) => a + d.steps, 0);
  const activeDays = series.filter((d) => d.steps > 0);
  const avg = activeDays.length ? Math.round(total / activeDays.length) : 0;
  const best = series.reduce((a, d) => (d.steps > a.steps ? d : a), series[0] || { steps: 0 });
  const goalDays = series.filter((d) => d.steps >= STEP_GOAL).length;
  const maxBar = Math.max(STEP_GOAL * 1.1, ...series.map((d) => d.steps));

  const stepsCount = useCountUp(today.steps);
  const progress = today.steps / STEP_GOAL;
  const fmt = (n) => Number(n || 0).toLocaleString();

  // Sliding indicator for the period selector
  const [segWidth, setSegWidth] = useState(0);
  const segAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(segAnim, {
      toValue: PERIODS.findIndex((p) => p.key === period),
      useNativeDriver: true,
      friction: 9,
      tension: 90,
    }).start();
  }, [period, segAnim]);

  // Gentle bob for the walking icon
  const bob = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [bob]);

  const labelFor = (d, i) => {
    if (period === "week") return d.date.format("dd");
    return i % 5 === 0 || i === series.length - 1 ? d.date.format("D") : "";
  };

  return (
    <View style={styles.container}>
      <SharedHeader title={t("activity.title")} />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ACCENT} colors={[ACCENT]} />}
      >
        {noDevice ? (
          <FadeInView style={styles.notice}>
            <Ionicons name="watch-outline" size={20} color={UI.muted} />
            <Text style={styles.noticeText}>{t("activity.noDevice")}</Text>
          </FadeInView>
        ) : null}

        {/* Today ring */}
        <FadeInView style={styles.ringCard}>
          <Text style={styles.kicker}>{t("activity.today")}</Text>
          <View style={styles.ringWrap}>
            <GoalRing progress={progress} />
            <View style={styles.ringCenter}>
              <Animated.View
                style={{ transform: [{ translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) }] }}
              >
                <MaterialCommunityIcons name="walk" size={28} color={ACCENT} />
              </Animated.View>
              {loading ? (
                <ActivityIndicator color={ACCENT} style={{ marginTop: 8 }} />
              ) : (
                <Text style={styles.ringValue}>{fmt(stepsCount)}</Text>
              )}
              <Text style={styles.ringLabel}>{t("activity.ofGoal", { goal: fmt(STEP_GOAL) })}</Text>
            </View>
          </View>
          <View style={styles.goalPill}>
            <Ionicons name={progress >= 1 ? "trophy" : "flag-outline"} size={14} color={ACCENT} />
            <Text style={styles.goalText}>
              {progress >= 1
                ? t("activity.goalReached")
                : t("activity.stepsToGo", { steps: fmt(Math.max(STEP_GOAL - today.steps, 0)) })}
            </Text>
          </View>
        </FadeInView>

        {/* Distance + calories */}
        <View style={styles.statRow}>
          {[
            { key: "distance", icon: "map-marker-distance", value: today.distance, unit: t("activity.km"), label: t("activity.distance"), tone: { fg: "#1570EF", bg: "#EBF3FF" } },
            { key: "calorie", icon: "fire", value: today.calorie, unit: t("activity.kcal"), label: t("activity.calories"), tone: { fg: "#EA580C", bg: "#FFF1E8" } },
          ].map((s, i) => (
            <FadeInView key={s.key} delay={100 + i * 70} style={styles.statCard}>
              <View style={[styles.statIcon, { backgroundColor: s.tone.bg }]}>
                <MaterialCommunityIcons name={s.icon} size={20} color={s.tone.fg} />
              </View>
              <Text style={styles.statLabel}>{s.label}</Text>
              <Text style={styles.statValue}>
                {fmt(Math.round(s.value * 100) / 100)} <Text style={styles.statUnit}>{s.unit}</Text>
              </Text>
            </FadeInView>
          ))}
        </View>

        {/* Steps chart */}
        <FadeInView delay={220} style={styles.chartCard}>
          <View style={styles.chartHead}>
            <Text style={styles.cardTitle}>{t("activity.stepsHistory")}</Text>
            <View
              style={styles.segment}
              onLayout={(e) => setSegWidth((e.nativeEvent.layout.width - 6) / PERIODS.length)}
            >
              {segWidth > 0 ? (
                <Animated.View
                  style={[
                    styles.segmentIndicator,
                    {
                      width: segWidth,
                      transform: [
                        {
                          translateX: segAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0, isRTL ? -segWidth : segWidth],
                          }),
                        },
                      ],
                    },
                  ]}
                />
              ) : null}
              {PERIODS.map((p) => (
                <PressableScale key={p.key} onPress={() => setPeriod(p.key)} style={styles.segmentItem} scaleTo={0.97}>
                  <Text style={[styles.segmentText, period === p.key && styles.segmentTextActive]}>{t(p.label)}</Text>
                </PressableScale>
              ))}
            </View>
          </View>

          <View style={styles.chart}>
            <View style={[styles.goalLine, { bottom: 20 + (STEP_GOAL / maxBar) * BAR_HEIGHT }]}>
              <Text style={styles.goalLineText}>{fmt(STEP_GOAL)}</Text>
            </View>
            {series.map((d, i) => (
              <View key={`${period}-${d.key}`} style={styles.barCol}>
                <Bar
                  height={(d.steps / maxBar) * BAR_HEIGHT}
                  highlight={i === series.length - 1}
                  reached={d.steps >= STEP_GOAL}
                  delay={i * (period === "week" ? 60 : 18)}
                />
                <Text style={styles.barLabel}>{labelFor(d, i)}</Text>
              </View>
            ))}
          </View>

          <View style={styles.summaryRow}>
            {[
              { label: t("activity.total"), value: fmt(total) },
              { label: t("activity.dailyAverage"), value: fmt(avg) },
              { label: t("activity.bestDay"), value: best?.steps ? fmt(best.steps) : "--", sub: best?.steps ? best.date.format("ddd D") : "" },
            ].map((s, i) => (
              <View key={s.label} style={[styles.summaryCell, i > 0 && styles.summaryDivider]}>
                <Text style={styles.summaryValue}>{s.value}</Text>
                <Text style={styles.summaryLabel}>{s.label}</Text>
                {s.sub ? <Text style={styles.summarySub}>{s.sub}</Text> : null}
              </View>
            ))}
          </View>
        </FadeInView>

        {/* Insight */}
        <FadeInView delay={300} style={styles.insight}>
          <View style={styles.insightIcon}>
            <Ionicons name="sparkles" size={18} color={ACCENT} />
          </View>
          <Text style={styles.insightText}>
            {total === 0 ? t("activity.noActivity") : t("activity.goalDays", { count: goalDays, days })}
          </Text>
        </FadeInView>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: UI.canvas,
  },
  content: {
    padding: 16,
    paddingBottom: 130,
  },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: UI.fill,
  },
  noticeText: {
    flex: 1,
    marginStart: 8,
    fontFamily: "Tajawal-Medium",
    fontSize: 13,
    color: UI.muted,
    textAlign: "left",
  },
  ringCard: {
    alignItems: "center",
    paddingVertical: 20,
    borderRadius: 28,
    backgroundColor: UI.bg,
    borderWidth: 1,
    borderColor: UI.line,
  },
  kicker: {
    fontFamily: "Tajawal-Bold",
    fontSize: 14,
    color: UI.muted,
  },
  ringWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    marginTop: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  ringCenter: {
    position: "absolute",
    alignItems: "center",
  },
  ringValue: {
    marginTop: 2,
    fontFamily: "Tajawal-Bold",
    fontSize: 38,
    lineHeight: 46,
    color: UI.ink,
  },
  ringLabel: {
    fontFamily: "Tajawal-Regular",
    fontSize: 13,
    color: UI.muted,
  },
  goalPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: ACCENT_SOFT,
  },
  goalText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 13,
    color: ACCENT,
  },
  statRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  statCard: {
    flex: 1,
    padding: 14,
    borderRadius: 22,
    backgroundColor: UI.bg,
    borderWidth: 1,
    borderColor: UI.line,
  },
  statIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  statLabel: {
    marginTop: 10,
    fontFamily: "Tajawal-Medium",
    fontSize: 12.5,
    color: UI.muted,
    textAlign: "left",
  },
  statValue: {
    fontFamily: "Tajawal-Bold",
    fontSize: 22,
    color: UI.ink,
    textAlign: "left",
  },
  statUnit: {
    fontFamily: "Tajawal-Medium",
    fontSize: 13,
    color: UI.muted,
  },
  chartCard: {
    marginTop: 12,
    padding: 16,
    borderRadius: 24,
    backgroundColor: UI.bg,
    borderWidth: 1,
    borderColor: UI.line,
  },
  chartHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cardTitle: {
    fontFamily: "Tajawal-Bold",
    fontSize: 16,
    color: UI.ink,
    textAlign: "left",
  },
  segment: {
    flexDirection: "row",
    width: 150,
    padding: 3,
    borderRadius: 12,
    backgroundColor: UI.fill,
  },
  segmentIndicator: {
    position: "absolute",
    top: 3,
    bottom: 3,
    start: 3,
    borderRadius: 9,
    backgroundColor: UI.bg,
    shadowColor: UI.ink,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  segmentItem: {
    flex: 1,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 12.5,
    color: UI.muted,
  },
  segmentTextActive: {
    color: UI.ink,
  },
  chart: {
    flexDirection: "row",
    alignItems: "flex-end",
    height: BAR_HEIGHT + 20,
    marginTop: 18,
  },
  goalLine: {
    position: "absolute",
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: "#9BD5CC",
  },
  goalLineText: {
    position: "absolute",
    top: -16,
    end: 0,
    fontFamily: "Tajawal-Bold",
    fontSize: 10,
    color: ACCENT,
  },
  barCol: {
    flex: 1,
    alignItems: "center",
  },
  barTrack: {
    width: "100%",
    height: BAR_HEIGHT,
    justifyContent: "flex-end",
    alignItems: "center",
    overflow: "hidden",
  },
  bar: {
    width: "62%",
    maxWidth: 22,
    borderRadius: 6,
  },
  barLabel: {
    height: 20,
    paddingTop: 5,
    fontFamily: "Tajawal-Regular",
    fontSize: 10.5,
    color: UI.faint,
  },
  summaryRow: {
    flexDirection: "row",
    marginTop: 14,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: UI.canvas,
  },
  summaryCell: {
    flex: 1,
    alignItems: "center",
  },
  summaryDivider: {
    borderStartWidth: 1,
    borderStartColor: UI.line,
  },
  summaryValue: {
    fontFamily: "Tajawal-Bold",
    fontSize: 17,
    color: UI.ink,
  },
  summaryLabel: {
    fontFamily: "Tajawal-Regular",
    fontSize: 11.5,
    color: UI.muted,
  },
  summarySub: {
    fontFamily: "Tajawal-Medium",
    fontSize: 10.5,
    color: ACCENT,
  },
  insight: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
    padding: 14,
    borderRadius: 20,
    backgroundColor: ACCENT_SOFT,
  },
  insightIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  insightText: {
    flex: 1,
    marginStart: 10,
    fontFamily: "Tajawal-Medium",
    fontSize: 13.5,
    lineHeight: 19,
    color: "#0B6B60",
    textAlign: "left",
  },
});
