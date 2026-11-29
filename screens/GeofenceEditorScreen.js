import { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Dimensions,
  StatusBar,
} from "react-native";
import MapView, { Marker, Circle } from "react-native-maps";
import Slider from "@react-native-community/slider";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { useLanguage } from "../context/LanguageContext";
import { createGeofence, updateGeofence, deleteGeofenceItem, getLocationData } from "../services/api";
import Storage from "../utils/storage";
import { getErrorMessage } from "../utils/errorMessage";
import { UI, SHADOW, SHADOW_SM } from "../styles/ui";
import { FadeInView, PressableScale, PulseRing } from "../components/motion";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");
const MAP_HEIGHT = Math.round(SCREEN_HEIGHT * 0.46);
const ZONE = "#0E9384";
const PRESETS = [100, 250, 500, 1000, 2000];
const MIN_RADIUS = 50;
const MAX_RADIUS = 5000;

// report_when values used by the backend
export const ALERT_TYPES = [
  { value: 0, icon: "log-in-outline", label: "geofence.alertEnter" },
  { value: 1, icon: "log-out-outline", label: "geofence.alertExit" },
  { value: 2, icon: "swap-horizontal", label: "geofence.alertBoth" },
];

export const formatRadius = (m) => (m >= 1000 ? `${(m / 1000).toFixed(m % 1000 ? 1 : 0)} km` : `${Math.round(m)} m`);

// Zoom level that keeps the whole circle visible
const deltaFor = (radius) => Math.max(0.004, (radius * 2.6) / 111000);

export default function GeofenceEditorScreen() {
  const { t, isRTL } = useLanguage();
  const navigation = useNavigation();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  const mapRef = useRef(null);

  const existing = route.params?.selectedGeofence || null;
  const isEdit = !!existing?.uid;

  const [name, setName] = useState(existing?.name || "");
  const [radius, setRadius] = useState(Number(existing?.radius) || 250);
  const [center, setCenter] = useState(
    isEdit ? { latitude: parseFloat(existing.lat), longitude: parseFloat(existing.lng) } : null
  );
  const [watchLocation, setWatchLocation] = useState(null);
  const [alertType, setAlertType] = useState(
    typeof existing?.report_when === "number" ? existing.report_when : 2
  );
  const [mapType, setMapType] = useState("standard");
  const [loading, setLoading] = useState(!isEdit);
  const [saving, setSaving] = useState(false);

  // ---------- locate the watch (or phone as fallback) ----------
  useEffect(() => {
    (async () => {
      try {
        const deviceId = await Storage.getDeviceId();
        if (deviceId) {
          const res = await getLocationData(deviceId);
          const loc = res?.data?.[0]?.location;
          const lat = parseFloat(loc?.latitude);
          const lng = parseFloat(loc?.longitude);
          if (!isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0) {
            const point = { latitude: lat, longitude: lng };
            setWatchLocation(point);
            if (!isEdit) setCenter(point);
            return;
          }
        }
        if (!isEdit) {
          const { status } = await Location.requestForegroundPermissionsAsync();
          if (status === "granted") {
            const { coords } = await Location.getCurrentPositionAsync({});
            setCenter({ latitude: coords.latitude, longitude: coords.longitude });
          } else {
            setCenter({ latitude: 25.2048, longitude: 55.2708 }); // Dubai fallback
          }
        }
      } catch (e) {
        if (!isEdit) setCenter({ latitude: 25.2048, longitude: 55.2708 });
      } finally {
        setLoading(false);
      }
    })();
  }, [isEdit]);

  const focus = (point, r = radius) => {
    if (!point) return;
    mapRef.current?.animateToRegion(
      { ...point, latitudeDelta: deltaFor(r), longitudeDelta: deltaFor(r) },
      450
    );
  };

  const moveCenter = (point) => {
    setCenter(point);
    Haptics.selectionAsync().catch(() => {});
  };

  const pickRadius = (value) => {
    setRadius(value);
    Haptics.selectionAsync().catch(() => {});
    focus(center, value);
  };

  // ---------- save / delete ----------
  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert(t("common.error"), t("geofenceAdd.errorNameRequired"));
      return;
    }
    if (!center) {
      Alert.alert(t("common.error"), t("geofenceAdd.errorLocationRequired"));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        radius: Math.round(radius),
        lat: parseFloat(center.latitude.toFixed(6)),
        lng: parseFloat(center.longitude.toFixed(6)),
        status: isEdit ? existing.status !== false : true,
        report_when: alertType,
      };
      if (isEdit) {
        await updateGeofence({ uid: existing.uid, ...payload });
      } else {
        const deviceId = await Storage.getDeviceId();
        if (!deviceId) {
          Alert.alert(t("common.error"), t("geofenceAdd.errorNoDevice"));
          return;
        }
        await createGeofence({ device_id: String(deviceId), ...payload });
      }
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      navigation.goBack();
    } catch (error) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      if (__DEV__) console.warn("Geofence save failed:", JSON.stringify(error));
      if (error?.isSessionExpired) return;
      const msg = getErrorMessage(error, "");
      Alert.alert(
        isEdit ? t("geofence.updateFailedTitle") : t("geofence.createFailedTitle"),
        /already exists/i.test(msg)
          ? t("geofenceAdd.duplicateGeofenceName")
          : /network|timeout|took too long/i.test(msg)
          ? t("geofence.networkError")
          : msg || t("geofenceAdd.errorCreateFailed")
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    Alert.alert(t("geofenceEdit.confirmDelete"), t("geofenceEdit.confirmDeleteMessage"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await deleteGeofenceItem(existing.uid);
            await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            navigation.goBack();
          } catch (e) {
            Alert.alert(t("common.error"), t("geofence.deleteFailed"));
          }
        },
      },
    ]);
  };

  const sliderValue = Math.min(Math.max(radius, MIN_RADIUS), MAX_RADIUS);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      {/* Map */}
      <View style={[styles.mapArea, { height: MAP_HEIGHT + 30 }]}>
        {center ? (
          <MapView
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={{ ...center, latitudeDelta: deltaFor(radius), longitudeDelta: deltaFor(radius) }}
            mapType={mapType}
            onPress={(e) => moveCenter(e.nativeEvent.coordinate)}
            showsCompass={false}
            toolbarEnabled={false}
            mapPadding={{ top: insets.top + 56, right: 0, bottom: 40, left: 0 }}
          >
            <Circle
              center={center}
              radius={radius}
              fillColor="rgba(14,147,132,0.16)"
              strokeColor={ZONE}
              strokeWidth={2}
            />
            <Marker
              coordinate={center}
              draggable
              onDragEnd={(e) => moveCenter(e.nativeEvent.coordinate)}
              anchor={{ x: 0.5, y: 1 }}
            >
              <View style={styles.pinWrap}>
                <View style={styles.pinHead}>
                  <Ionicons name="shield-checkmark" size={16} color={UI.bg} />
                </View>
                <View style={styles.pinStem} />
              </View>
            </Marker>
            {watchLocation ? (
              <Marker coordinate={watchLocation} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges>
                <View style={styles.watchHalo}>
                  <PulseRing size={26} color={UI.ink} duration={2000} />
                  <View style={styles.watchDot}>
                    <Ionicons name="watch" size={12} color={UI.bg} />
                  </View>
                </View>
              </Marker>
            ) : null}
          </MapView>
        ) : (
          <View style={styles.mapLoading}>
            <ActivityIndicator color={ZONE} />
            <Text style={styles.mapLoadingText}>{t("geofenceAdd.loadingLocation")}</Text>
          </View>
        )}

        {/* Top bar */}
        <View style={[styles.topBar, { top: insets.top + 8 }]}>
          <PressableScale onPress={() => navigation.goBack()} style={styles.roundButton} accessibilityLabel="Back">
            <Ionicons name={isRTL ? "arrow-forward" : "arrow-back"} size={20} color={UI.ink} />
          </PressableScale>
          <View style={styles.titlePill}>
            <Text style={styles.titleText}>{isEdit ? t("geofence.editZone") : t("geofence.addZone")}</Text>
          </View>
          <PressableScale
            onPress={() =>
              setMapType((m) => (m === "standard" ? "satellite" : m === "satellite" ? "hybrid" : "standard"))
            }
            style={styles.roundButton}
            accessibilityLabel={t("home.mapType")}
          >
            <Ionicons name="layers-outline" size={20} color={UI.ink} />
          </PressableScale>
        </View>

        {/* Map helpers */}
        <View style={styles.mapHelpers}>
          <View style={styles.hintPill}>
            <Ionicons name="hand-left-outline" size={13} color={UI.inkSoft} />
            <Text style={styles.hintText}>{t("geofence.tapMapHint")}</Text>
          </View>
          {watchLocation ? (
            <PressableScale
              onPress={() => {
                moveCenter(watchLocation);
                focus(watchLocation);
              }}
              style={styles.smallButton}
              accessibilityLabel={t("geofence.useWatchLocation")}
            >
              <Ionicons name="watch-outline" size={18} color={UI.ink} />
            </PressableScale>
          ) : null}
          <PressableScale onPress={() => focus(center)} style={styles.smallButton} accessibilityLabel={t("home.recenter")}>
            <Ionicons name="locate" size={18} color={UI.ink} />
          </PressableScale>
        </View>
      </View>

      {/* Form panel */}
      <KeyboardAvoidingView
        style={[styles.panel, { top: MAP_HEIGHT }]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.panelContent, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.handle} />

          {/* Name */}
          <FadeInView>
            <Text style={styles.label}>{t("geofence.nameLabel")}</Text>
            <View style={styles.inputRow}>
              <Ionicons name="pricetag-outline" size={18} color={UI.faint} />
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder={t("geofence.namePlaceholder")}
                placeholderTextColor={UI.faint}
                style={styles.input}
                maxLength={40}
                selectionColor={ZONE}
              />
            </View>
          </FadeInView>

          {/* Radius */}
          <FadeInView delay={60} style={styles.block}>
            <View style={styles.radiusHead}>
              <Text style={styles.label}>{t("geofence.radius")}</Text>
              <Text style={styles.radiusValue}>{formatRadius(radius)}</Text>
            </View>
            <Slider
              style={styles.slider}
              minimumValue={MIN_RADIUS}
              maximumValue={MAX_RADIUS}
              step={50}
              value={sliderValue}
              onValueChange={setRadius}
              onSlidingComplete={(v) => focus(center, v)}
              minimumTrackTintColor={ZONE}
              maximumTrackTintColor={UI.line}
              thumbTintColor={ZONE}
              inverted={isRTL}
            />
            <View style={styles.presets}>
              {PRESETS.map((p) => {
                const active = Math.round(radius) === p;
                return (
                  <PressableScale
                    key={p}
                    onPress={() => pickRadius(p)}
                    style={[styles.preset, active && styles.presetActive]}
                  >
                    <Text style={[styles.presetText, active && styles.presetTextActive]}>{formatRadius(p)}</Text>
                  </PressableScale>
                );
              })}
            </View>
          </FadeInView>

          {/* Alert type */}
          <FadeInView delay={120} style={styles.block}>
            <Text style={styles.label}>{t("geofence.alertWhen")}</Text>
            <View style={styles.alertRow}>
              {ALERT_TYPES.map((a) => {
                const active = alertType === a.value;
                return (
                  <PressableScale
                    key={a.value}
                    onPress={() => {
                      setAlertType(a.value);
                      Haptics.selectionAsync().catch(() => {});
                    }}
                    style={[styles.alertOption, active && styles.alertOptionActive]}
                  >
                    <Ionicons name={a.icon} size={20} color={active ? UI.bg : ZONE} />
                    <Text style={[styles.alertText, active && styles.alertTextActive]} numberOfLines={1}>
                      {t(a.label)}
                    </Text>
                  </PressableScale>
                );
              })}
            </View>
          </FadeInView>

          {/* Actions */}
          <FadeInView delay={180} style={styles.block}>
            <PressableScale onPress={handleSave} disabled={saving || loading} style={styles.saveButton}>
              {saving ? (
                <ActivityIndicator color={UI.bg} />
              ) : (
                <>
                  <Ionicons name="checkmark-circle" size={20} color={UI.bg} />
                  <Text style={styles.saveText}>{isEdit ? t("geofence.saveChanges") : t("geofence.createZone")}</Text>
                </>
              )}
            </PressableScale>
            {isEdit ? (
              <PressableScale onPress={handleDelete} style={styles.deleteButton}>
                <Ionicons name="trash-outline" size={18} color={UI.danger} />
                <Text style={styles.deleteText}>{t("geofence.deleteGeofence")}</Text>
              </PressableScale>
            ) : null}
          </FadeInView>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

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
  mapLoading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  mapLoadingText: {
    fontFamily: "Tajawal-Medium",
    fontSize: 13,
    color: UI.muted,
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
  mapHelpers: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  hintPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.95)",
    ...SHADOW_SM,
  },
  hintText: {
    flex: 1,
    marginStart: 6,
    fontFamily: "Tajawal-Medium",
    fontSize: 12,
    color: UI.inkSoft,
    textAlign: "left",
  },
  smallButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
    ...SHADOW_SM,
  },
  pinWrap: {
    alignItems: "center",
  },
  pinHead: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: ZONE,
    borderWidth: 3,
    borderColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  pinStem: {
    width: 3,
    height: 10,
    borderRadius: 2,
    backgroundColor: ZONE,
  },
  watchHalo: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  watchDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: UI.ink,
    borderWidth: 2,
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
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: UI.line,
    marginBottom: 14,
  },
  block: {
    marginTop: 18,
  },
  label: {
    marginBottom: 8,
    fontFamily: "Tajawal-Bold",
    fontSize: 14,
    color: UI.inkSoft,
    textAlign: "left",
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    height: 52,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: UI.fill,
  },
  input: {
    flex: 1,
    height: "100%",
    marginStart: 10,
    fontFamily: "Tajawal-Medium",
    fontSize: 16,
    color: UI.ink,
    textAlign: "left",
  },
  radiusHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  radiusValue: {
    fontFamily: "Tajawal-Bold",
    fontSize: 20,
    color: ZONE,
  },
  slider: {
    width: "100%",
    height: 36,
  },
  presets: {
    flexDirection: "row",
    gap: 8,
  },
  preset: {
    flex: 1,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: UI.fill,
  },
  presetActive: {
    backgroundColor: ZONE,
  },
  presetText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 12,
    color: UI.inkSoft,
  },
  presetTextActive: {
    color: UI.bg,
  },
  alertRow: {
    flexDirection: "row",
    gap: 8,
  },
  alertOption: {
    flex: 1,
    height: 72,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: UI.careSoft,
  },
  alertOptionActive: {
    backgroundColor: ZONE,
  },
  alertText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 12,
    color: ZONE,
  },
  alertTextActive: {
    color: UI.bg,
  },
  saveButton: {
    height: 56,
    borderRadius: 18,
    backgroundColor: UI.ink,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  saveText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 16,
    color: UI.bg,
  },
  deleteButton: {
    marginTop: 10,
    height: 50,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: UI.dangerSoft,
  },
  deleteText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 15,
    color: UI.danger,
  },
});
