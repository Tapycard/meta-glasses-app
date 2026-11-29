import { useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Alert,
  Switch,
  ActivityIndicator,
} from "react-native";
import MapView, { Circle, Marker } from "react-native-maps";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { SharedHeader } from "../../components/SharedHeader";
import { useLanguage } from "../../context/LanguageContext";
import { getGeofence, updateGeofence, deleteGeofenceItem, getLocationData } from "../../services/api";
import Storage from "../../utils/storage";
import { UI, SHADOW, SHADOW_SM } from "../../styles/ui";
import { FadeInView, PressableScale, PulseRing } from "../../components/motion";
import { ALERT_TYPES, formatRadius } from "../GeofenceEditorScreen";

const ZONE = "#0E9384";

export const GeofenceTab = () => {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { t, isRTL } = useLanguage();
  const mapRef = useRef(null);

  const [geofences, setGeofences] = useState([]);
  const [watchLocation, setWatchLocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [focusedId, setFocusedId] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const deviceId = await Storage.getDeviceId();
      if (!deviceId) {
        setGeofences([]);
        return;
      }
      const [zonesRes, locRes] = await Promise.allSettled([
        getGeofence(deviceId),
        getLocationData(deviceId),
      ]);
      const zones =
        zonesRes.status === "fulfilled" && Array.isArray(zonesRes.value?.data)
          ? zonesRes.value.data.filter((g) => g.uid)
          : [];
      setGeofences(zones);

      const loc = locRes.status === "fulfilled" ? locRes.value?.data?.[0]?.location : null;
      const lat = parseFloat(loc?.latitude);
      const lng = parseFloat(loc?.longitude);
      setWatchLocation(!isNaN(lat) && !isNaN(lng) && lat !== 0 ? { latitude: lat, longitude: lng } : null);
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

  // Fit the overview map to every zone (and the watch)
  const fitAll = () => {
    const points = geofences
      .map((g) => ({ latitude: parseFloat(g.lat), longitude: parseFloat(g.lng) }))
      .filter((p) => !isNaN(p.latitude) && !isNaN(p.longitude));
    if (watchLocation) points.push(watchLocation);
    if (points.length) {
      mapRef.current?.fitToCoordinates(points, {
        edgePadding: { top: 60, right: 60, bottom: 60, left: 60 },
        animated: true,
      });
    }
  };

  const focusZone = (g) => {
    setFocusedId(g.uid);
    const d = Math.max(0.004, ((Number(g.radius) || 200) * 2.6) / 111000);
    mapRef.current?.animateToRegion(
      { latitude: parseFloat(g.lat), longitude: parseFloat(g.lng), latitudeDelta: d, longitudeDelta: d },
      450
    );
    Haptics.selectionAsync().catch(() => {});
  };

  const toggleActive = async (g, value) => {
    setBusyId(g.uid);
    setGeofences((list) => list.map((z) => (z.uid === g.uid ? { ...z, status: value } : z)));
    try {
      await updateGeofence({
        uid: g.uid,
        name: g.name,
        radius: Number(g.radius),
        lat: parseFloat(g.lat),
        lng: parseFloat(g.lng),
        status: value,
        report_when: typeof g.report_when === "number" ? g.report_when : 2,
      });
      Haptics.selectionAsync().catch(() => {});
    } catch (e) {
      setGeofences((list) => list.map((z) => (z.uid === g.uid ? { ...z, status: !value } : z)));
      Alert.alert(t("common.error"), t("geofence.statusFailed"));
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = (g) => {
    Alert.alert(t("geofenceEdit.confirmDelete"), t("geofenceEdit.confirmDeleteMessage"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await deleteGeofenceItem(g.uid);
            setGeofences((list) => list.filter((z) => z.uid !== g.uid));
            await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          } catch (e) {
            Alert.alert(t("common.error"), t("geofence.deleteFailed"));
          }
        },
      },
    ]);
  };

  const activeCount = geofences.filter((g) => g.status !== false).length;
  const firstZone = geofences[0];
  const initialCenter = watchLocation ||
    (firstZone ? { latitude: parseFloat(firstZone.lat), longitude: parseFloat(firstZone.lng) } : { latitude: 25.2048, longitude: 55.2708 });

  return (
    <View style={styles.container}>
      <SharedHeader title={t("geofence.title")} />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 170 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ZONE} colors={[ZONE]} />}
      >
        {/* Overview map */}
        <FadeInView style={styles.mapCard}>
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={{ ...initialCenter, latitudeDelta: 0.05, longitudeDelta: 0.05 }}
            onMapReady={fitAll}
            scrollEnabled
            zoomEnabled
            toolbarEnabled={false}
            showsCompass={false}
          >
            {geofences.map((g) => {
              const active = g.status !== false;
              const focused = focusedId === g.uid;
              return (
                <Circle
                  key={`c-${g.uid}`}
                  center={{ latitude: parseFloat(g.lat), longitude: parseFloat(g.lng) }}
                  radius={Number(g.radius) || 100}
                  strokeWidth={focused ? 3 : 2}
                  strokeColor={active ? ZONE : UI.faint}
                  fillColor={active ? (focused ? "rgba(14,147,132,0.26)" : "rgba(14,147,132,0.14)") : "rgba(161,165,174,0.15)"}
                />
              );
            })}
            {watchLocation ? (
              <Marker coordinate={watchLocation} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges>
                <View style={styles.watchHalo}>
                  <PulseRing size={24} color={UI.ink} duration={2000} />
                  <View style={styles.watchDot}>
                    <Ionicons name="watch" size={11} color={UI.bg} />
                  </View>
                </View>
              </Marker>
            ) : null}
          </MapView>

          <View style={styles.mapBadge}>
            <View style={[styles.mapBadgeDot, { backgroundColor: activeCount ? ZONE : UI.faint }]} />
            <Text style={styles.mapBadgeText}>
              {t("geofence.zonesSummary", { total: geofences.length, active: activeCount })}
            </Text>
          </View>
          <PressableScale onPress={fitAll} style={styles.fitButton} accessibilityLabel={t("geofence.showAll")}>
            <Ionicons name="scan-outline" size={18} color={UI.ink} />
          </PressableScale>
        </FadeInView>

        {/* Zones */}
        <FadeInView delay={80} style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t("geofence.yourZones")}</Text>
          {geofences.length ? <Text style={styles.sectionCount}>{geofences.length}</Text> : null}
        </FadeInView>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={ZONE} />
            <Text style={styles.emptyText}>{t("geofence.loadingGeofences")}</Text>
          </View>
        ) : geofences.length === 0 ? (
          <FadeInView delay={120} style={styles.empty}>
            <View style={styles.emptyIcon}>
              <MaterialCommunityIcons name="map-marker-radius" size={36} color={ZONE} />
            </View>
            <Text style={styles.emptyTitle}>{t("geofence.emptyTitle")}</Text>
            <Text style={styles.emptyText}>{t("geofence.emptyText")}</Text>
          </FadeInView>
        ) : (
          geofences.map((g, i) => {
            const active = g.status !== false;
            const alert = ALERT_TYPES.find((a) => a.value === g.report_when) || ALERT_TYPES[2];
            return (
              <FadeInView key={g.uid} delay={120 + i * 60}>
                <PressableScale
                  onPress={() => focusZone(g)}
                  scaleTo={0.98}
                  style={[styles.zoneCard, focusedId === g.uid && styles.zoneCardFocused]}
                >
                  <View style={styles.zoneTop}>
                    <View style={[styles.zoneIcon, !active && styles.zoneIconOff]}>
                      <MaterialCommunityIcons name="map-marker-radius" size={22} color={active ? ZONE : UI.faint} />
                    </View>
                    <View style={styles.zoneInfo}>
                      <Text style={[styles.zoneName, !active && styles.zoneNameOff]} numberOfLines={1}>
                        {g.name || "—"}
                      </Text>
                      <Text style={styles.zoneStatus}>{active ? t("geofence.active") : t("geofence.paused")}</Text>
                    </View>
                    <Switch
                      value={active}
                      disabled={busyId === g.uid}
                      onValueChange={(v) => toggleActive(g, v)}
                      trackColor={{ false: UI.line, true: ZONE }}
                      thumbColor="#FFFFFF"
                    />
                  </View>

                  <View style={styles.zoneMeta}>
                    <View style={styles.chip}>
                      <Ionicons name="resize-outline" size={13} color={UI.inkSoft} />
                      <Text style={styles.chipText}>{formatRadius(Number(g.radius) || 0)}</Text>
                    </View>
                    <View style={styles.chip}>
                      <Ionicons name={alert.icon} size={13} color={UI.inkSoft} />
                      <Text style={styles.chipText}>{t(alert.label)}</Text>
                    </View>
                    <View style={styles.zoneActions}>
                      <PressableScale
                        onPress={() => navigation.navigate("EditGeofenceScreen", { selectedGeofence: g })}
                        style={styles.iconAction}
                        accessibilityLabel={t("geofence.editZone")}
                      >
                        <Ionicons name="create-outline" size={18} color={UI.ink} />
                      </PressableScale>
                      <PressableScale
                        onPress={() => confirmDelete(g)}
                        style={[styles.iconAction, styles.iconActionDanger]}
                        accessibilityLabel={t("geofence.deleteGeofence")}
                      >
                        <Ionicons name="trash-outline" size={18} color={UI.danger} />
                      </PressableScale>
                    </View>
                  </View>
                </PressableScale>
              </FadeInView>
            );
          })
        )}
      </ScrollView>

      {/* Add zone */}
      <FadeInView delay={200} style={[styles.fabWrap, { bottom: Math.max(insets.bottom, 12) + 86 }]}>
        <PressableScale onPress={() => navigation.navigate("AddGeofence")} style={styles.fab}>
          <Ionicons name="add" size={22} color={UI.bg} />
          <Text style={styles.fabText}>{t("geofence.addZone")}</Text>
        </PressableScale>
      </FadeInView>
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
  },
  mapCard: {
    height: 230,
    borderRadius: 24,
    overflow: "hidden",
    backgroundColor: "#E9EDF1",
    borderWidth: 1,
    borderColor: UI.line,
  },
  mapBadge: {
    position: "absolute",
    top: 12,
    start: 12,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.95)",
    ...SHADOW_SM,
  },
  mapBadgeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginEnd: 6,
  },
  mapBadgeText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 12.5,
    color: UI.ink,
  },
  fitButton: {
    position: "absolute",
    top: 10,
    end: 10,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
    ...SHADOW_SM,
  },
  watchHalo: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  watchDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: UI.ink,
    borderWidth: 2,
    borderColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 20,
    marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: "Tajawal-Bold",
    fontSize: 17,
    color: UI.ink,
    textAlign: "left",
  },
  sectionCount: {
    minWidth: 28,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: UI.careSoft,
    color: ZONE,
    fontFamily: "Tajawal-Bold",
    fontSize: 13,
    textAlign: "center",
  },
  loadingBox: {
    alignItems: "center",
    paddingVertical: 40,
    gap: 8,
  },
  empty: {
    alignItems: "center",
    paddingVertical: 32,
    paddingHorizontal: 24,
    borderRadius: 24,
    backgroundColor: UI.bg,
    borderWidth: 1,
    borderColor: UI.line,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: UI.careSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    marginTop: 14,
    fontFamily: "Tajawal-Bold",
    fontSize: 17,
    color: UI.ink,
    textAlign: "center",
  },
  emptyText: {
    marginTop: 4,
    fontFamily: "Tajawal-Regular",
    fontSize: 13.5,
    lineHeight: 19,
    color: UI.muted,
    textAlign: "center",
  },
  zoneCard: {
    marginBottom: 10,
    padding: 14,
    borderRadius: 22,
    backgroundColor: UI.bg,
    borderWidth: 1.5,
    borderColor: UI.line,
  },
  zoneCardFocused: {
    borderColor: ZONE,
  },
  zoneTop: {
    flexDirection: "row",
    alignItems: "center",
  },
  zoneIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: UI.careSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  zoneIconOff: {
    backgroundColor: UI.fill,
  },
  zoneInfo: {
    flex: 1,
    marginHorizontal: 12,
  },
  zoneName: {
    fontFamily: "Tajawal-Bold",
    fontSize: 16,
    color: UI.ink,
    textAlign: "left",
  },
  zoneNameOff: {
    color: UI.muted,
  },
  zoneStatus: {
    fontFamily: "Tajawal-Regular",
    fontSize: 12.5,
    color: UI.muted,
    textAlign: "left",
  },
  zoneMeta: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
    gap: 8,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 15,
    backgroundColor: UI.fill,
  },
  chipText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 12,
    color: UI.inkSoft,
  },
  zoneActions: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
  },
  iconAction: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: UI.fill,
    alignItems: "center",
    justifyContent: "center",
  },
  iconActionDanger: {
    backgroundColor: UI.dangerSoft,
  },
  fabWrap: {
    position: "absolute",
    end: 16,
  },
  fab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 52,
    paddingHorizontal: 20,
    borderRadius: 26,
    backgroundColor: UI.ink,
    ...SHADOW,
  },
  fabText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 15,
    color: UI.bg,
  },
});
