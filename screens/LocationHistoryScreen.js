import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Dimensions,
  Platform,
  StatusBar,
} from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";
import Slider from "@react-native-community/slider";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import moment from "moment";
import { useLanguage } from "../context/LanguageContext";
import { getLocation } from "../services/api";
import Storage from "../utils/storage";
import { UI, SHADOW, SHADOW_SM } from "../styles/ui";
import { FadeInView, PressableScale, PulseRing } from "../components/motion";
import { formatDateTime } from "../utils/healthMetrics";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");
const MAP_HEIGHT = Math.round(SCREEN_HEIGHT * 0.5);
const ROUTE = "#0E9384";
const REPLAY_MS = 9000; // whole route replays in about 9 seconds

// Distance between two points in metres
const haversine = (a, b) => {
  const R = 6371000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

const formatDistance = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

const RANGES = [
  { key: "today", label: "history.today" },
  { key: "yesterday", label: "history.yesterday" },
  { key: "week", label: "history.last7Days" },
  { key: "custom", label: "history.pickDate" },
];

const rangeFor = (key, customDate) => {
  switch (key) {
    case "yesterday":
      return [moment().subtract(1, "day").startOf("day"), moment().subtract(1, "day").endOf("day")];
    case "week":
      return [moment().subtract(6, "days").startOf("day"), moment()];
    case "custom":
      return [moment(customDate).startOf("day"), moment(customDate).endOf("day")];
    default:
      return [moment().startOf("day"), moment()];
  }
};

export const LocationHistoryScreen = () => {
  const { t, isRTL } = useLanguage();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const mapRef = useRef(null);

  const [range, setRange] = useState("today");
  const [customDate, setCustomDate] = useState(new Date());
  const [showPicker, setShowPicker] = useState(false);
  const [points, setPoints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [mapType, setMapType] = useState("standard");
  const [playing, setPlaying] = useState(false);
  const [cursor, setCursor] = useState(0);
  const timer = useRef(null);

  // ---------- data ----------
  const load = useCallback(async () => {
    setLoading(true);
    stop();
    try {
      const deviceId = await Storage.getDeviceId();
      if (!deviceId) return setPoints([]);
      const [from, to] = rangeFor(range, customDate);
      const res = await getLocation(String(deviceId), formatDateTime(from.toDate()), formatDateTime(to.toDate()));
      const data = Array.isArray(res?.data) ? res.data : [];
      const clean = data
        .map((r) => ({
          latitude: parseFloat(r.latitude),
          longitude: parseFloat(r.longitude),
          time: r.created_at,
          speed: r.speed != null ? Number(r.speed) : null,
        }))
        .filter((p) => !isNaN(p.latitude) && !isNaN(p.longitude) && p.latitude !== 0 && p.longitude !== 0 && p.time)
        .sort((a, b) => new Date(a.time) - new Date(b.time));
      setPoints(clean);
      setCursor(clean.length ? clean.length - 1 : 0);
    } catch (e) {
      setPoints([]);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, customDate]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => () => clearInterval(timer.current), []);

  // Fit the route on screen whenever new points arrive
  useEffect(() => {
    if (points.length && mapRef.current) {
      setTimeout(() => {
        mapRef.current?.fitToCoordinates(points, {
          edgePadding: { top: insets.top + 90, right: 50, bottom: 70, left: 50 },
          animated: true,
        });
      }, 300);
    }
  }, [points, insets.top]);

  // ---------- stats ----------
  const stats = useMemo(() => {
    let dist = 0;
    for (let i = 1; i < points.length; i++) dist += haversine(points[i - 1], points[i]);
    const span = points.length > 1 ? moment(points[points.length - 1].time).diff(moment(points[0].time), "minutes") : 0;
    return { dist, span };
  }, [points]);

  const formatSpan = (mins) => {
    if (!mins) return "--";
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return h ? `${h}h ${m}m` : `${m}m`;
  };

  // ---------- replay ----------
  const stop = () => {
    clearInterval(timer.current);
    timer.current = null;
    setPlaying(false);
  };

  const play = () => {
    if (points.length < 2) return;
    Haptics.selectionAsync().catch(() => {});
    let i = cursor >= points.length - 1 ? 0 : cursor;
    setCursor(i);
    setPlaying(true);
    const step = Math.max(16, REPLAY_MS / points.length);
    clearInterval(timer.current);
    timer.current = setInterval(() => {
      i += 1;
      if (i >= points.length) {
        stop();
        return;
      }
      setCursor(i);
      if (i % 10 === 0) {
        mapRef.current?.animateCamera({ center: points[i] }, { duration: step * 10 });
      }
    }, step);
  };

  const current = points[cursor];
  const travelled = useMemo(() => points.slice(0, cursor + 1), [points, cursor]);

  const onPickDate = (event, date) => {
    setShowPicker(Platform.OS === "ios");
    if (date) {
      setCustomDate(date);
      setRange("custom");
    }
  };

  const rangeLabel = (r) =>
    r.key === "custom" && range === "custom" ? moment(customDate).format("DD MMM") : t(r.label);

  // Timeline: newest first, at most 40 rows
  const timeline = useMemo(() => [...points].reverse().slice(0, 40), [points]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      {/* Map */}
      <View style={[styles.mapArea, { height: MAP_HEIGHT + 30 }]}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          mapType={mapType}
          initialRegion={{ latitude: 25.2048, longitude: 55.2708, latitudeDelta: 0.2, longitudeDelta: 0.2 }}
          showsCompass={false}
          toolbarEnabled={false}
        >
          {points.length > 1 ? (
            <>
              <Polyline coordinates={points} strokeColor="rgba(14,147,132,0.25)" strokeWidth={6} />
              <Polyline coordinates={travelled} strokeColor={ROUTE} strokeWidth={5} lineCap="round" lineJoin="round" />
              <Marker coordinate={points[0]} anchor={{ x: 0.5, y: 0.5 }}>
                <View style={[styles.endpoint, { backgroundColor: UI.success }]}>
                  <Ionicons name="flag" size={11} color={UI.bg} />
                </View>
              </Marker>
            </>
          ) : null}
          {current ? (
            <Marker coordinate={current} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges>
              <View style={styles.watchHalo}>
                <PulseRing size={28} color={ROUTE} duration={1800} />
                <View style={styles.watchDot}>
                  <Ionicons name="watch" size={13} color={UI.bg} />
                </View>
              </View>
            </Marker>
          ) : null}
        </MapView>

        {loading ? (
          <View style={styles.mapOverlay}>
            <ActivityIndicator color={ROUTE} />
          </View>
        ) : null}

        {/* Top bar */}
        <FadeInView offset={-10} style={[styles.topBar, { top: insets.top + 8 }]}>
          <PressableScale onPress={() => navigation.goBack()} style={styles.roundButton} accessibilityLabel="Back">
            <Ionicons name={isRTL ? "arrow-forward" : "arrow-back"} size={20} color={UI.ink} />
          </PressableScale>
          <View style={styles.titlePill}>
            <Text style={styles.titleText}>{t("locationHistory.title")}</Text>
          </View>
          <PressableScale
            onPress={() => setMapType((m) => (m === "standard" ? "satellite" : m === "satellite" ? "hybrid" : "standard"))}
            style={styles.roundButton}
            accessibilityLabel={t("home.mapType")}
          >
            <Ionicons name="layers-outline" size={20} color={UI.ink} />
          </PressableScale>
        </FadeInView>

        {/* Current point time */}
        {current && points.length > 1 ? (
          <View style={styles.timePill}>
            <Ionicons name="time-outline" size={14} color={UI.inkSoft} />
            <Text style={styles.timePillText}>{moment(current.time).format("ddd D MMM, HH:mm")}</Text>
          </View>
        ) : null}
      </View>

      {/* Panel */}
      <FadeInView delay={60} offset={60} style={[styles.panel, { top: MAP_HEIGHT }]}>
        <ScrollView
          contentContainerStyle={[styles.panelContent, { paddingBottom: insets.bottom + 24 }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.handle} />

          {/* Date chips */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {RANGES.map((r) => {
              const active = range === r.key;
              return (
                <PressableScale
                  key={r.key}
                  onPress={() => (r.key === "custom" ? setShowPicker(true) : setRange(r.key))}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  {r.key === "custom" ? (
                    <Ionicons name="calendar-outline" size={14} color={active ? UI.bg : UI.inkSoft} />
                  ) : null}
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{rangeLabel(r)}</Text>
                </PressableScale>
              );
            })}
          </ScrollView>

          {/* Stats */}
          <View style={styles.statsRow}>
            {[
              { icon: "map-marker-distance", value: points.length > 1 ? formatDistance(stats.dist) : "--", label: t("history.distance") },
              { icon: "clock-outline", value: formatSpan(stats.span), label: t("history.timeSpan") },
              { icon: "map-marker-multiple-outline", value: String(points.length), label: t("history.points") },
            ].map((s, i) => (
              <View key={s.label} style={[styles.statCell, i > 0 && styles.statDivider]}>
                <MaterialCommunityIcons name={s.icon} size={18} color={ROUTE} />
                <Text style={styles.statValue}>{s.value}</Text>
                <Text style={styles.statLabel}>{s.label}</Text>
              </View>
            ))}
          </View>

          {/* Replay */}
          {points.length > 1 ? (
            <View style={styles.replay}>
              <PressableScale onPress={playing ? stop : play} style={styles.playButton} accessibilityLabel={playing ? "Pause" : "Play"}>
                <Ionicons name={playing ? "pause" : "play"} size={22} color={UI.bg} />
              </PressableScale>
              <View style={styles.replayBody}>
                <Slider
                  style={styles.slider}
                  minimumValue={0}
                  maximumValue={points.length - 1}
                  step={1}
                  value={cursor}
                  onSlidingStart={stop}
                  onValueChange={(v) => setCursor(Math.round(v))}
                  minimumTrackTintColor={ROUTE}
                  maximumTrackTintColor={UI.line}
                  thumbTintColor={ROUTE}
                  inverted={isRTL}
                />
                <View style={styles.replayTimes}>
                  <Text style={styles.replayTime}>{moment(points[0].time).format("HH:mm")}</Text>
                  <Text style={styles.replayTime}>{moment(points[points.length - 1].time).format("HH:mm")}</Text>
                </View>
              </View>
            </View>
          ) : null}

          {/* Timeline */}
          {loading ? null : points.length === 0 ? (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <MaterialCommunityIcons name="map-search-outline" size={32} color={ROUTE} />
              </View>
              <Text style={styles.emptyTitle}>{t("locationHistory.noHistoryFound")}</Text>
              <Text style={styles.emptyText}>{t("locationHistory.tryDifferentRange")}</Text>
            </View>
          ) : (
            <>
              <Text style={styles.sectionTitle}>{t("history.timeline")}</Text>
              <View style={styles.timeline}>
                {timeline.map((p, i) => {
                  const idx = points.length - 1 - i;
                  const selected = idx === cursor;
                  return (
                    <PressableScale
                      key={`${p.time}-${i}`}
                      scaleTo={0.98}
                      onPress={() => {
                        stop();
                        setCursor(idx);
                        mapRef.current?.animateCamera({ center: p, zoom: 16 }, { duration: 400 });
                      }}
                      style={styles.tlRow}
                    >
                      <View style={styles.tlRail}>
                        <View style={[styles.tlDot, selected && styles.tlDotActive, i === 0 && styles.tlDotLatest]} />
                        {i < timeline.length - 1 ? <View style={styles.tlLine} /> : null}
                      </View>
                      <View style={[styles.tlCard, selected && styles.tlCardActive]}>
                        <View style={styles.tlTop}>
                          <Text style={styles.tlTime}>{moment(p.time).format("HH:mm")}</Text>
                          <Text style={styles.tlDate}>{moment(p.time).format("ddd D MMM")}</Text>
                          {i === 0 ? (
                            <View style={styles.latestPill}>
                              <Text style={styles.latestText}>{t("history.latest")}</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.tlCoords}>
                          {p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}
                          {p.speed ? `  ·  ${Math.round(p.speed)} km/h` : ""}
                        </Text>
                      </View>
                    </PressableScale>
                  );
                })}
              </View>
            </>
          )}
        </ScrollView>
      </FadeInView>

      {showPicker ? (
        <DateTimePicker
          value={customDate}
          mode="date"
          maximumDate={new Date()}
          display={Platform.OS === "ios" ? "inline" : "default"}
          onChange={onPickDate}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: UI.canvas,
  },
  mapArea: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: "#E9EDF1",
  },
  mapOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.4)",
  },
  topBar: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
    ...SHADOW_SM,
  },
  titlePill: {
    paddingHorizontal: 18,
    height: 40,
    borderRadius: 20,
    backgroundColor: UI.bg,
    justifyContent: "center",
    ...SHADOW_SM,
  },
  titleText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 15,
    color: UI.ink,
  },
  timePill: {
    position: "absolute",
    bottom: 44,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.96)",
    ...SHADOW_SM,
  },
  timePillText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 13,
    color: UI.ink,
  },
  endpoint: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  watchHalo: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  watchDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: UI.ink,
    borderWidth: 3,
    borderColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
  },

  // Panel
  panel: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: UI.bg,
    ...SHADOW,
    shadowOffset: { width: 0, height: -6 },
  },
  panelContent: {
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: UI.line,
    marginBottom: 12,
  },
  chips: {
    gap: 8,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: UI.fill,
  },
  chipActive: {
    backgroundColor: UI.ink,
  },
  chipText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 13,
    color: UI.inkSoft,
  },
  chipTextActive: {
    color: UI.bg,
  },
  statsRow: {
    flexDirection: "row",
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 18,
    backgroundColor: UI.canvas,
  },
  statCell: {
    flex: 1,
    alignItems: "center",
  },
  statDivider: {
    borderStartWidth: 1,
    borderStartColor: UI.line,
  },
  statValue: {
    marginTop: 4,
    fontFamily: "Tajawal-Bold",
    fontSize: 17,
    color: UI.ink,
  },
  statLabel: {
    fontFamily: "Tajawal-Regular",
    fontSize: 11.5,
    color: UI.muted,
  },
  replay: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 14,
  },
  playButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: ROUTE,
    alignItems: "center",
    justifyContent: "center",
  },
  replayBody: {
    flex: 1,
    marginStart: 8,
  },
  slider: {
    width: "100%",
    height: 34,
  },
  replayTimes: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 12,
  },
  replayTime: {
    fontFamily: "Tajawal-Medium",
    fontSize: 11.5,
    color: UI.muted,
  },
  sectionTitle: {
    marginTop: 20,
    marginBottom: 8,
    fontFamily: "Tajawal-Bold",
    fontSize: 16,
    color: UI.ink,
    textAlign: "left",
  },
  timeline: {
    paddingBottom: 8,
  },
  tlRow: {
    flexDirection: "row",
  },
  tlRail: {
    width: 22,
    alignItems: "center",
  },
  tlDot: {
    width: 12,
    height: 12,
    marginTop: 16,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: ROUTE,
    backgroundColor: UI.bg,
  },
  tlDotActive: {
    backgroundColor: ROUTE,
  },
  tlDotLatest: {
    borderColor: UI.ink,
    backgroundColor: UI.ink,
  },
  tlLine: {
    flex: 1,
    width: 2,
    backgroundColor: UI.line,
  },
  tlCard: {
    flex: 1,
    marginStart: 8,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: UI.canvas,
  },
  tlCardActive: {
    backgroundColor: "#E6F6F4",
  },
  tlTop: {
    flexDirection: "row",
    alignItems: "center",
  },
  tlTime: {
    fontFamily: "Tajawal-Bold",
    fontSize: 15,
    color: UI.ink,
  },
  tlDate: {
    flex: 1,
    marginStart: 8,
    fontFamily: "Tajawal-Regular",
    fontSize: 12,
    color: UI.muted,
    textAlign: "left",
  },
  latestPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: UI.ink,
  },
  latestText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 10.5,
    color: UI.bg,
  },
  tlCoords: {
    marginTop: 2,
    fontFamily: "Tajawal-Regular",
    fontSize: 12,
    color: UI.muted,
    textAlign: "left",
  },
  empty: {
    alignItems: "center",
    paddingVertical: 28,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: "#E6F6F4",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    marginTop: 12,
    fontFamily: "Tajawal-Bold",
    fontSize: 15.5,
    color: UI.ink,
    textAlign: "center",
  },
  emptyText: {
    marginTop: 4,
    fontFamily: "Tajawal-Regular",
    fontSize: 13,
    color: UI.muted,
    textAlign: "center",
  },
});
