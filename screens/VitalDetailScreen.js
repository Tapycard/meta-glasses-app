import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Animated,
  Easing,
  Pressable,
  Modal,
  ActivityIndicator,
  StatusBar,
  RefreshControl,
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { MaterialCommunityIcons, Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import moment from "moment";
import { useLanguage } from "../context/LanguageContext";
import { getMedicalDataByCategory } from "../services/api";
import Storage from "../utils/storage";
import { UI } from "../styles/ui";
import { FadeInView, PressableScale } from "../components/motion";
import { METRICS, formatDateTime, statusOf, STATUS_STYLE } from "../utils/healthMetrics";

// Period options for the detail view, each with its own bucketing for the range chart
const RANGES = {
  today: {
    label: "health.today",
    start: () => moment().startOf("day"),
    buckets: () =>
      Array.from({ length: 8 }, (_, i) => {
        const from = moment().startOf("day").add(i * 3, "hours");
        return { from, to: from.clone().add(3, "hours"), label: from.format("HH") };
      }),
  },
  week: {
    label: "health.week",
    start: () => moment().startOf("day").subtract(6, "days"),
    buckets: () =>
      Array.from({ length: 7 }, (_, i) => {
        const from = moment().startOf("day").subtract(6 - i, "days");
        return { from, to: from.clone().add(1, "day"), label: from.format("dd") };
      }),
  },
  month: {
    label: "health.month",
    start: () => moment().startOf("day").subtract(29, "days"),
    buckets: () =>
      Array.from({ length: 6 }, (_, i) => {
        const from = moment().startOf("day").subtract(29 - i * 5, "days");
        return { from, to: from.clone().add(5, "days"), label: from.format("DD/MM") };
      }),
  },
};
const RANGE_ORDER = ["today", "week", "month"];
const CHART_HEIGHT = 170;

// ---------- animated pieces ----------

// Capsule bar that grows from its centre
function RangeBar({ top, height, color, delay, single }) {
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    grow.setValue(0);
    Animated.timing(grow, {
      toValue: 1,
      duration: 600,
      delay,
      easing: Easing.out(Easing.back(1.2)),
      useNativeDriver: true,
    }).start();
  }, [grow, delay, top, height]);

  return (
    <Animated.View
      style={[
        single ? styles.dot : styles.capsule,
        {
          top,
          height: single ? 14 : Math.max(height, 14),
          backgroundColor: color,
          opacity: grow,
          transform: [{ scaleY: grow }],
        },
      ]}
    />
  );
}

// Badge in the hero: slowly rotating scalloped shape with a beating icon
function HeroBadge({ metric }) {
  const spin = useRef(new Animated.Value(0)).current;
  const beat = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const spinLoop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 14000, easing: Easing.linear, useNativeDriver: true })
    );
    const beatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(beat, { toValue: 1.18, duration: 150, useNativeDriver: true }),
        Animated.timing(beat, { toValue: 1, duration: 150, useNativeDriver: true }),
        Animated.timing(beat, { toValue: 1.1, duration: 120, useNativeDriver: true }),
        Animated.timing(beat, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.delay(1000),
      ])
    );
    spinLoop.start();
    beatLoop.start();
    return () => {
      spinLoop.stop();
      beatLoop.stop();
    };
  }, [spin, beat]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });

  return (
    <View style={styles.badge}>
      <View style={[styles.blob, styles.blobLarge, { backgroundColor: metric.tone.bg }]} />
      <View style={[styles.blob, styles.blobSmall, { backgroundColor: metric.tone.fg, opacity: 0.25 }]} />
      <View style={[styles.blobDot, { backgroundColor: metric.tone.fg }]} />
      <Animated.View style={{ transform: [{ rotate }] }}>
        <MaterialCommunityIcons name="decagram" size={118} color={metric.tone.fg} />
      </Animated.View>
      <Animated.View style={[styles.badgeIcon, { transform: [{ scale: beat }] }]}>
        <MaterialCommunityIcons name={metric.heroIcon || metric.icon} size={40} color={UI.bg} />
      </Animated.View>
    </View>
  );
}

// Bar whose segments animate to their share of readings
function ZoneBar({ parts }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, { toValue: 1, duration: 800, delay: 200, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [anim, parts]);

  return (
    <View style={styles.zoneTrack}>
      {parts.map((p) =>
        p.share > 0 ? (
          <Animated.View
            key={p.key}
            style={{
              height: "100%",
              backgroundColor: p.color,
              width: anim.interpolate({ inputRange: [0, 1], outputRange: ["0%", `${p.share * 100}%`] }),
            }}
          />
        ) : null
      )}
    </View>
  );
}

// ---------- screen ----------

export default function VitalDetailScreen() {
  const { t, isRTL } = useLanguage();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const route = useRoute();
  const metricKey = METRICS[route.params?.metric] && route.params.metric !== "wellness" ? route.params.metric : "heart";
  const metric = METRICS[metricKey];

  const [range, setRange] = useState("today");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const deviceId = await Storage.getDeviceId();
      if (!deviceId) return setRows([]);
      const res = await getMedicalDataByCategory(
        String(deviceId),
        metric.category,
        formatDateTime(RANGES[range].start().toDate()),
        formatDateTime(new Date())
      );
      const data = res?.status_code === 200 && Array.isArray(res.data) ? res.data : [];
      setRows(
        data
          .filter((r) => r.created_at)
          .map((r) => ({ value: metric.read(r), value2: metric.read2?.(r), time: r.created_at }))
          .filter((r) => !isNaN(r.value))
          .sort((a, b) => new Date(a.time) - new Date(b.time))
      );
    } catch (e) {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [range, metric]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const unit = metric.unit === "bpm" ? t("health.bpm") : metric.unit;
  const fmt = (v) => (metricKey === "temperature" ? Number(v).toFixed(1) : Math.round(v));
  const show = (r) => (metricKey === "blood" ? `${r.value}/${r.value2}` : fmt(r.value));

  // ----- range chart buckets -----
  const buckets = useMemo(() => {
    return RANGES[range].buckets().map((b) => {
      const inside = rows.filter((r) => {
        const tm = moment(r.time);
        return !tm.isBefore(b.from) && tm.isBefore(b.to);
      });
      const vals = inside.map((r) => r.value);
      return {
        ...b,
        min: vals.length ? Math.min(...vals) : null,
        max: vals.length ? Math.max(...vals) : null,
        count: vals.length,
      };
    });
  }, [rows, range]);

  const all = rows.map((r) => r.value);
  const lo = all.length ? Math.min(...all) : null;
  const hi = all.length ? Math.max(...all) : null;
  const pad = lo != null ? Math.max((hi - lo) * 0.15, metricKey === "temperature" ? 0.3 : 3) : 0;
  const axisMin = lo != null ? lo - pad : 0;
  const axisMax = hi != null ? hi + pad : 1;
  const toY = (v) => CHART_HEIGHT - ((v - axisMin) / (axisMax - axisMin || 1)) * CHART_HEIGHT;

  const peak = rows.length ? rows.reduce((a, b) => (b.value > a.value ? b : a)) : null;
  const latest = rows.length ? rows[rows.length - 1] : null;

  // ----- zones -----
  const zones = useMemo(() => {
    const counts = { low: 0, normal: 0, high: 0 };
    rows.forEach((r) => {
      const s = statusOf(metricKey, r.value);
      if (s) counts[s] += 1;
    });
    const total = rows.length || 1;
    return {
      counts,
      parts: [
        { key: "low", color: STATUS_STYLE.low.fg, share: counts.low / total },
        { key: "normal", color: STATUS_STYLE.normal.fg, share: counts.normal / total },
        { key: "high", color: STATUS_STYLE.high.fg, share: counts.high / total },
      ],
    };
  }, [rows, metricKey]);

  const zoneHeadline =
    !rows.length
      ? t("health.noDataAvailable")
      : zones.counts.normal / rows.length >= 0.7
      ? t("health.withinNormal")
      : zones.counts.high >= zones.counts.low
      ? t("health.mostlyHigh")
      : t("health.mostlyLow");

  const rangeLabel = (r) => (r === "today" ? t("health.today") : t(RANGES[r].label));

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      {/* Top bar: back - period picker - spacer */}
      <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
        <PressableScale onPress={() => navigation.goBack()} style={styles.iconButton} accessibilityLabel="Back">
          <Ionicons name={isRTL ? "arrow-forward" : "arrow-back"} size={22} color={UI.ink} />
        </PressableScale>
        <Pressable onPress={() => setPickerOpen(true)} style={styles.periodButton} hitSlop={8}>
          <Text style={styles.periodText}>{rangeLabel(range)}</Text>
          <Ionicons name="chevron-down" size={16} color={UI.ink} />
        </Pressable>
        <View style={styles.iconButton} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={metric.tone.fg} colors={[metric.tone.fg]} />}
      >
        {/* Hero */}
        <FadeInView style={styles.hero}>
          <HeroBadge metric={metric} />
          <Text style={styles.title}>{t(metric.label)}</Text>
          <Text style={styles.subtitle}>
            {range === "today" ? t("health.yourDayIndicators") : t("health.yourPeriodIndicators")}
          </Text>
        </FadeInView>

        {/* Range chart card */}
        <FadeInView delay={120} style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.cardIcon}>
              <MaterialCommunityIcons name={metric.icon} size={18} color={UI.ink} />
            </View>
            <View style={styles.cardHeaderText}>
              <Text style={styles.cardKicker}>{t("health.chartOf", { name: t(metric.label) })}</Text>
              <Text style={styles.cardTitle}>
                {lo != null ? `${fmt(lo)}–${fmt(hi)} ${unit}` : "--"}
              </Text>
            </View>
          </View>

          {loading ? (
            <View style={styles.chartEmpty}>
              <ActivityIndicator color={metric.tone.fg} />
            </View>
          ) : !rows.length ? (
            <View style={styles.chartEmpty}>
              <MaterialCommunityIcons name="chart-bar" size={32} color={UI.faint} />
              <Text style={styles.emptyText}>{t("health.noDataAvailable")}</Text>
            </View>
          ) : (
            <View style={styles.chart}>
              {buckets.map((b, i) => (
                <View key={`${range}-${i}`} style={styles.column}>
                  <View style={styles.columnTrack}>
                    <View style={styles.gridLine} />
                    {b.count > 0 ? (
                      <RangeBar
                        top={toY(b.max)}
                        height={toY(b.min) - toY(b.max)}
                        color={metric.tone.fg}
                        delay={i * 60}
                        single={b.min === b.max}
                      />
                    ) : null}
                  </View>
                  <Text style={styles.columnLabel}>{b.label}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Highlights */}
          {rows.length ? (
            <View style={styles.highlights}>
              <View style={styles.highlight}>
                <Text style={styles.highlightValue}>
                  {show(peak)} <Text style={styles.highlightUnit}>{unit}</Text>
                </Text>
                <Text style={styles.highlightLabel}>
                  {t("health.highest")} · {moment(peak.time).format(range === "today" ? "HH:mm" : "DD MMM, HH:mm")}
                </Text>
              </View>
              <View style={styles.highlightDivider} />
              <View style={styles.highlight}>
                <Text style={styles.highlightValue}>
                  {show(latest)} <Text style={styles.highlightUnit}>{unit}</Text>
                </Text>
                <Text style={styles.highlightLabel}>
                  {t("health.latest")} · {moment(latest.time).format(range === "today" ? "HH:mm" : "DD MMM, HH:mm")}
                </Text>
              </View>
            </View>
          ) : null}
        </FadeInView>

        {/* Zone card */}
        <FadeInView delay={220} style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.cardIcon}>
              <Ionicons name="pie-chart" size={17} color={UI.ink} />
            </View>
            <View style={styles.cardHeaderText}>
              <Text style={styles.cardKicker}>{t("health.zoneOf", { name: t(metric.label) })}</Text>
              <Text style={styles.cardTitle}>{zoneHeadline}</Text>
            </View>
          </View>

          <Text style={styles.zoneCaption}>
            {t("health.normalRange")}: {metric.range[0]}–{metric.range[1]} {unit}
          </Text>
          <ZoneBar parts={zones.parts} />

          <View style={styles.zoneLegend}>
            {["low", "normal", "high"].map((k) => (
              <View key={k} style={styles.zoneItem}>
                <Text style={styles.zoneCount}>{zones.counts[k]}</Text>
                <View style={styles.zoneLabelRow}>
                  <View style={[styles.zoneDot, { backgroundColor: STATUS_STYLE[k].fg }]} />
                  <Text style={styles.zoneLabel}>{t(`health.status.${k}`)}</Text>
                </View>
              </View>
            ))}
          </View>
          <Text style={styles.zoneFoot}>{t("health.readingsCount", { count: rows.length })}</Text>
        </FadeInView>

        {/* Readings */}
        {rows.length ? (
          <FadeInView delay={300} style={[styles.card, styles.listCard]}>
            <Text style={[styles.cardKicker, styles.listTitle]}>{t("health.recentReadings")}</Text>
            {[...rows]
              .reverse()
              .slice(0, 8)
              .map((r, i, arr) => {
                const st = statusOf(metricKey, r.value);
                return (
                  <View key={`${r.time}-${i}`} style={[styles.row, i < arr.length - 1 && styles.rowDivider]}>
                    <View>
                      <Text style={styles.rowTime}>{moment(r.time).format("HH:mm")}</Text>
                      <Text style={styles.rowDate}>{moment(r.time).format("ddd, DD MMM")}</Text>
                    </View>
                    <View style={styles.rowRight}>
                      {st ? (
                        <View style={[styles.rowPill, { backgroundColor: STATUS_STYLE[st].bg }]}>
                          <Text style={[styles.rowPillText, { color: STATUS_STYLE[st].fg }]}>
                            {t(`health.status.${st}`)}
                          </Text>
                        </View>
                      ) : null}
                      <Text style={styles.rowValue}>
                        {show(r)} <Text style={styles.highlightUnit}>{unit}</Text>
                      </Text>
                    </View>
                  </View>
                );
              })}
          </FadeInView>
        ) : null}

        <View style={styles.disclaimer}>
          <Ionicons name="information-circle-outline" size={15} color={UI.muted} />
          <Text style={styles.disclaimerText}>{t("health.notMedicalUse")}</Text>
        </View>
      </ScrollView>

      {/* Period picker */}
      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={styles.pickerOverlay} onPress={() => setPickerOpen(false)}>
          <View style={[styles.pickerCard, { marginTop: insets.top + 56 }]}>
            {RANGE_ORDER.map((r) => (
              <Pressable
                key={r}
                style={styles.pickerItem}
                onPress={() => {
                  setRange(r);
                  setPickerOpen(false);
                }}
              >
                <Text style={[styles.pickerText, r === range && styles.pickerTextActive]}>{rangeLabel(r)}</Text>
                {r === range ? <Ionicons name="checkmark" size={18} color={metric.tone.fg} /> : null}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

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
    paddingBottom: 4,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  periodButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  periodText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 16,
    color: UI.ink,
  },
  content: {
    paddingHorizontal: 16,
  },

  // Hero
  hero: {
    alignItems: "center",
    paddingTop: 4,
    paddingBottom: 18,
  },
  badge: {
    width: 170,
    height: 150,
    alignItems: "center",
    justifyContent: "center",
  },
  blob: {
    position: "absolute",
    borderRadius: 999,
  },
  blobLarge: {
    width: 74,
    height: 96,
    end: 18,
    top: 6,
    transform: [{ rotate: "28deg" }],
  },
  blobSmall: {
    width: 64,
    height: 52,
    start: 26,
    bottom: 10,
    transform: [{ rotate: "-20deg" }],
  },
  blobDot: {
    position: "absolute",
    width: 12,
    height: 12,
    borderRadius: 6,
    start: 34,
    top: 22,
  },
  badgeIcon: {
    position: "absolute",
  },
  title: {
    marginTop: 6,
    fontFamily: "Tajawal-Bold",
    fontSize: 30,
    color: UI.ink,
    textAlign: "center",
  },
  subtitle: {
    fontFamily: "Tajawal-Regular",
    fontSize: 14,
    color: UI.muted,
    textAlign: "center",
  },

  // Cards
  card: {
    marginBottom: 12,
    padding: 16,
    borderRadius: 26,
    backgroundColor: "#FAFAF8",
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  cardIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: "#ECECEA",
    alignItems: "center",
    justifyContent: "center",
  },
  cardHeaderText: {
    flex: 1,
    marginStart: 12,
  },
  cardKicker: {
    fontFamily: "Tajawal-Regular",
    fontSize: 13,
    color: UI.muted,
    textAlign: "left",
  },
  cardTitle: {
    fontFamily: "Tajawal-Bold",
    fontSize: 18,
    color: UI.ink,
    textAlign: "left",
  },

  // Range chart
  chart: {
    flexDirection: "row",
    marginTop: 16,
  },
  column: {
    flex: 1,
    alignItems: "center",
  },
  columnTrack: {
    width: "100%",
    height: CHART_HEIGHT,
    alignItems: "center",
  },
  gridLine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: "#E7E7E4",
  },
  capsule: {
    position: "absolute",
    width: 14,
    borderRadius: 7,
  },
  dot: {
    position: "absolute",
    width: 14,
    borderRadius: 7,
  },
  columnLabel: {
    marginTop: 8,
    fontFamily: "Tajawal-Regular",
    fontSize: 11,
    color: UI.faint,
  },
  chartEmpty: {
    height: CHART_HEIGHT + 26,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  emptyText: {
    fontFamily: "Tajawal-Medium",
    fontSize: 13,
    color: UI.muted,
  },
  highlights: {
    flexDirection: "row",
    marginTop: 16,
  },
  highlight: {
    flex: 1,
    alignItems: "center",
  },
  highlightDivider: {
    width: 1,
    backgroundColor: "#E7E7E4",
  },
  highlightValue: {
    fontFamily: "Tajawal-Bold",
    fontSize: 20,
    color: UI.ink,
  },
  highlightUnit: {
    fontFamily: "Tajawal-Medium",
    fontSize: 12,
    color: UI.muted,
  },
  highlightLabel: {
    marginTop: 2,
    fontFamily: "Tajawal-Regular",
    fontSize: 12,
    color: UI.muted,
  },

  // Zones
  zoneCaption: {
    marginTop: 14,
    marginBottom: 8,
    fontFamily: "Tajawal-Regular",
    fontSize: 12.5,
    color: UI.muted,
    textAlign: "left",
  },
  zoneTrack: {
    flexDirection: "row",
    height: 10,
    borderRadius: 5,
    backgroundColor: "#E7E7E4",
    overflow: "hidden",
  },
  zoneLegend: {
    flexDirection: "row",
    marginTop: 14,
  },
  zoneItem: {
    flex: 1,
    alignItems: "center",
  },
  zoneCount: {
    fontFamily: "Tajawal-Bold",
    fontSize: 20,
    color: UI.ink,
  },
  zoneLabelRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  zoneDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginEnd: 5,
  },
  zoneLabel: {
    fontFamily: "Tajawal-Regular",
    fontSize: 12,
    color: UI.muted,
  },
  zoneFoot: {
    marginTop: 10,
    fontFamily: "Tajawal-Regular",
    fontSize: 11.5,
    color: UI.faint,
    textAlign: "center",
  },

  // Readings list
  listCard: {
    paddingVertical: 8,
  },
  listTitle: {
    marginTop: 6,
    marginBottom: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: "#ECECEA",
  },
  rowTime: {
    fontFamily: "Tajawal-Bold",
    fontSize: 15,
    color: UI.ink,
    textAlign: "left",
  },
  rowDate: {
    fontFamily: "Tajawal-Regular",
    fontSize: 12,
    color: UI.muted,
    textAlign: "left",
  },
  rowRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  rowPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  rowPillText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 10.5,
  },
  rowValue: {
    fontFamily: "Tajawal-Bold",
    fontSize: 17,
    color: UI.ink,
  },
  disclaimer: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: 6,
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

  // Period picker
  pickerOverlay: {
    flex: 1,
    alignItems: "center",
    backgroundColor: "rgba(17,17,20,0.2)",
  },
  pickerCard: {
    width: 220,
    paddingVertical: 6,
    borderRadius: 18,
    backgroundColor: UI.bg,
    shadowColor: UI.ink,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 12,
  },
  pickerItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 13,
  },
  pickerText: {
    fontFamily: "Tajawal-Medium",
    fontSize: 15,
    color: UI.inkSoft,
  },
  pickerTextActive: {
    fontFamily: "Tajawal-Bold",
    color: UI.ink,
  },
});
