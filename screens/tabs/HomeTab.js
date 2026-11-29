import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  Dimensions,
  Platform,
  ActivityIndicator,
  Linking,
  Modal,
  ScrollView,
  RefreshControl,
  Animated,
  Easing,
  Alert,
  Image,
  Pressable,
  StatusBar,
} from "react-native";
import MapView, { Marker, Circle } from "react-native-maps";
import { MaterialIcons, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { GlobalColors } from "../../styles/global";
import { useNavigation, CommonActions, useFocusEffect } from "@react-navigation/native";
// REMOVED: useTheme import
import { getLocationData, getMedicalDataByDevice } from "../../services/api";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { UI, SHADOW, SHADOW_SM, CATEGORY_COLORS } from "../../styles/ui";
import { FadeInView, PressableScale, PulseRing, MOTION, useLoop } from "../../components/motion";
import { LinearGradient } from "expo-linear-gradient";
import { useData } from "../../context/DataContext";
import * as Haptics from "expo-haptics";
import * as Localization from "expo-localization";
import { useLanguage } from "../../context/LanguageContext";
import { AccessibilityInfo } from "react-native";
import * as Font from "expo-font";
import moment from "moment";
import Storage from "../../utils/storage";
import * as Notifications from "expo-notifications";
import sessionManager from "../../utils/sessionManager";

const { width, height } = Dimensions.get("window");
const ASPECT_RATIO = width / height;
const LATITUDE_DELTA = 0.02;
const LONGITUDE_DELTA = LATITUDE_DELTA * ASPECT_RATIO;
export const HomeTab = () => {
  // REMOVED: theme context usage
  const navigation = useNavigation();
  const [latitudeData, setLatitude] = useState(null);
  const [longitudeData, setLongitude] = useState(null);
  const [mapRegion, setMapRegion] = useState(null);
  const [hasValidLocation, setHasValidLocation] = useState(false);
const [completeDeviceData, setCompleteDeviceData] = useState(null);
  const [mapType, setMapType] = useState("standard");
  const [geofences, setGeofences] = useState([]);
  const [showGeofences, setShowGeofences] = useState(true);
  const [locationHistory, setLocationHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showDirectionsModal, setShowDirectionsModal] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [deviceData, setDeviceData] = useState({
    deviceImei: null,
    watchName: "Device",
    latitude: null,
    longitude: null,
    battery: 0,
    status: "Unknown",
    signalStrength: "Unknown",
    speed: 0,
  });
  const [batteryInfo, setBatteryInfo] = useState(0);
  const [lastUpdateTime, setLastUpdateTime] = useState("");
  const [gpsTime, setGpsTime] = useState("");
  const [speed, setSpeed] = useState(0);
  const [signal, setSignal] = useState(0);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const [locationResponse, setLocationResponse] = useState(null);
  const [deviceStatus, setDeviceStatus] = useState("Unknown");
  const [lastFetchTime, setLastFetchTime] = useState(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [hasLoadedData, setHasLoadedData] = useState(false);
  const { t, isRTL } = useLanguage();
  const mapRef = useRef(null);
  const insets = useSafeAreaInsets();
  const [showMoreSheet, setShowMoreSheet] = useState(false);

  // useEffect(() => {
  //   console.log("latitudeData", latitudeData);
  //   console.log("longitudeData", longitudeData);
  //   console.log("lastUpdateTime", lastUpdateTime);
  // }, [latitudeData, longitudeData, lastUpdateTime]);

  useEffect(() => {
    Notifications.requestPermissionsAsync().then(({ status }) => {
      if (status !== "granted") {
        alert(
          "Permission for notifications not granted. Notifications will not appear."
        );
      }
    });
  }, []);

  // Set up session manager logout callback
  useEffect(() => {
    sessionManager.setLogoutCallback(() => {
      navigation.dispatch(
        CommonActions.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        })
      );
    });
  }, [navigation]);

  useEffect(() => {
    async function loadFonts() {
      await Font.loadAsync(MaterialIcons.font);
    }
    loadFonts();
  }, []);

  const fetchDeviceData = useCallback(async (isInitialLoad = false) => {
    try {
      if (isInitialLoad) {
        setIsInitialLoading(true);
      }
      
      // console.log("HomeTab - Starting data fetch at:", new Date().toLocaleTimeString());
      
      const userData = await Storage.getUserData();
      if (!userData) {
        // console.log("HomeTab - No user data, skipping fetch");
        if (isInitialLoad) {
          setIsInitialLoading(false);
        }
        return;
      }

      const deviceId = await Storage.getDeviceId();
      if (!deviceId) {
        // console.warn("HomeTab - No device_id available, skipping fetch");
        // Alert.alert("Warning", "No device selected.");
        if (isInitialLoad) {
          setIsInitialLoading(false);
        }
        return;
      }

      // console.log("HomeTab - Fetching location for device_id:", deviceId);
      const response = await getLocationData(deviceId);
      // console.log("HomeTab - Device response received at:", new Date().toLocaleTimeString());
      setLastFetchTime(new Date().toLocaleTimeString());

    // Check if we have data array and it's not empty
    if (
      response.status_code === 200 &&
      response.data &&
      response.data.length > 0
    ) {
      const device = response.data[0]; 
      setCompleteDeviceData(device); // Store the complete device data

      // Normalize status to have consistent casing
      const normalizedStatus = device.status
        ? device.status.toLowerCase()
        : "unknown";

      setDeviceData((prev) => ({
        ...prev,
        deviceImei: deviceId,
        watchName: device.device_name || "Device",
        status: normalizedStatus,
      }));

        // Check if location exists and has valid data
        if (
          device.location &&
          device.location.latitude &&
          device.location.longitude
        ) {
          // console.log("Location data found:", device.location);
          console.log("DEBUG LOCATION RAW:", JSON.stringify(device.location, null, 2));

          // Convert GPS time from UTC to Gulf Standard Time (UTC+4) - for GPS time display
          const gpsTimeFromAPI = device.location.created_at || device.last_active || new Date();
          const gpsTimeFormatted = moment.utc(gpsTimeFromAPI).utcOffset(240).format("h:mm:ss A");

          // Set update time to current time when frontend receives data (every 3-5 seconds)
          const currentUpdateTime = moment().utcOffset(240).format("h:mm:ss A");

          const lat = parseFloat(device.location.latitude);
          const lng = parseFloat(device.location.longitude);
          console.log(`DEBUG LOCATION PARSED: lat=${lat}, lng=${lng}`);

          // Only set coordinates if they are valid (not 0, not NaN, within valid range)
          if (lat && lng && lat !== 0 && lng !== 0 && !isNaN(lat) && !isNaN(lng) && 
              lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
            
            setLatitude(lat);
            setLongitude(lng);
            setHasValidLocation(true);
            setBatteryInfo(parseInt(device.battery_percentage) || 0);
            setGpsTime(gpsTimeFormatted); // GPS time from API
            setLastUpdateTime(currentUpdateTime); // Current time when frontend receives data
            setSpeed(parseFloat(device.location.speed) || 0);
            setSignal(parseInt(device.location.signal) || 0);

            // Only update map region when we have valid location
            setMapRegion({
              latitude: lat,
              longitude: lng,
              latitudeDelta: LATITUDE_DELTA,
              longitudeDelta: LONGITUDE_DELTA,
            });

            setDeviceData((prev) => ({
              ...prev,
              latitude: lat,
              longitude: lng,
              battery: parseInt(device.battery_percentage) || 0,
              speed: device.location.speed || 0,
              signalStrength: device.location.signal || "Unknown",
              status: normalizedStatus,
            }));
            
            // Mark as loaded after successful data fetch
            if (isInitialLoad) {
              setIsInitialLoading(false);
              setHasLoadedData(true);
            }
          } else {
            // Invalid coordinates - treat as no location
            setLatitude(null);
            setLongitude(null);
            setHasValidLocation(false);
            setMapRegion(null);
            setBatteryInfo(parseInt(device.battery_percentage) || 0);
            setGpsTime(gpsTimeFormatted); // GPS time from API
            setLastUpdateTime(currentUpdateTime); // Current time when frontend receives data
            setSpeed(0);
            setSignal(0);

            setDeviceData((prev) => ({
              ...prev,
              latitude: null,
              longitude: null,
              battery: parseInt(device.battery_percentage) || 0,
              speed: 0,
              signalStrength: "Unknown",
              status: normalizedStatus,
            }));
            
            // Mark as loaded after successful data fetch (even with invalid location)
            if (isInitialLoad) {
              setIsInitialLoading(false);
              setHasLoadedData(true);
            }
          }
        } else {
          // Handle case where device exists but has no location data
          console.warn(
            "No valid location data for device:",
            deviceId,
            device.location
          );
          const gpsTimeFromAPI = device.last_active;
          const gpsTimeFormatted = gpsTimeFromAPI
            ? moment.utc(gpsTimeFromAPI).utcOffset(240).format("h:mm:ss A")
            : "";
          const currentUpdateTime = moment().utcOffset(240).format("h:mm:ss A");
          setLatitude(null);
          setLongitude(null);
          setHasValidLocation(false);
          setMapRegion(null);
          setBatteryInfo(parseInt(device.battery_percentage) || 0);
          setGpsTime(gpsTimeFormatted); // GPS time from API
          setLastUpdateTime(currentUpdateTime); // Current time when frontend receives data
          setSpeed(0);
          setSignal(0);
          setDeviceData((prev) => ({
            ...prev,
            latitude: null,
            longitude: null,
            battery: parseInt(device.battery_percentage) || 0,
            speed: 0,
            signalStrength: "Unknown",
            status: normalizedStatus,
            watchName: device.device_name || "Device",
          }));
          
          // Mark as loaded after successful data fetch
          if (isInitialLoad) {
            setIsInitialLoading(false);
            setHasLoadedData(true);
          }
        }
      } else {
        console.warn("No device data found in response:", response);
        // Set update time to current time even when no device data
        const currentUpdateTime = moment().utcOffset(240).format("h:mm:ss A");
        setGpsTime("No GPS data");
        setLastUpdateTime(currentUpdateTime);
        Alert.alert("Warning", "No device data available.");
      }
    } catch (error) {
      console.error(
        "Error fetching device data:",
        error.response?.data || error.message
      );
      
      // Set update time to current time even on error
      const currentUpdateTime = moment().utcOffset(240).format("h:mm:ss A");
      setGpsTime("No GPS data");
      setLastUpdateTime(currentUpdateTime);
      
      // Check if it's a session expiry error
      if (error.isSessionExpired) {
        console.log("Session expired - redirecting to login");
        await sessionManager.handleSessionExpiry();
        return; // Exit early, don't continue processing
      }
      
      // Just log the error, don't show any alerts
      console.log("Network error occurred, continuing without showing alert");
      
      // Mark as loaded even on error to show error state
      if (isInitialLoad) {
        setIsInitialLoading(false);
        setHasLoadedData(true);
      }
    }
  }, []);

  // Initial data fetch and interval setup
  useEffect(() => {
    let isMounted = true;
    const fetchData = async () => {
      if (isMounted) {
        await fetchDeviceData(true); // Initial load
      }
    };
    fetchData();
    const interval = setInterval(() => {
      if (isMounted) {
        fetchDeviceData(false); // Subsequent loads
      }
    }, 3000); // Reduced to 3 seconds for more frequent updates
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [fetchDeviceData]);

  // Refresh data when tab becomes focused (user switches to this tab)
  useFocusEffect(
    useCallback(() => {
      console.log("HomeTab focused - refreshing data");
      // Small delay to ensure smooth transition
      setTimeout(() => {
        fetchDeviceData(false); // Not initial load
      }, 100);
    }, [fetchDeviceData])
  );

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);

    try {
      await fetchDeviceData(false); // Not initial load
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      console.error("Refresh failed:", error);
    }

    setIsRefreshing(false);
  }, [fetchDeviceData]);

  const openInMaps = () => {
    const scheme = Platform.select({
      ios: "maps:0,0?q=",
      android: "geo:0,0?q=",
    });
    const latLng = `${latitudeData},${longitudeData}`;
    const label = deviceData?.watchName || "Device Location";
    const url = Platform.select({
      ios: `${scheme}${label}@${latLng}`,
      android: `${scheme}${latLng}(${label})`,
    });

    Linking.openURL(url);
  };

  const openInGoogleMaps = () => {
    const latLng = `${latitudeData},${longitudeData}`;
    const label = deviceData?.watchName || "Device Location";
    const url = `https://www.google.com/maps/search/?api=1&query=${latLng}`;
    Linking.openURL(url);
  };

  const toggleMapType = () => {
    setMapType((prev) => {
      switch (prev) {
        case "standard":
          return "satellite";
        case "satellite":
          return "hybrid";
        default:
          return "standard";
      }
    });
  };

  const handleMapTypePress = async () => {
    await Haptics.selectionAsync();
    toggleMapType();
  };

  const handleDirectionsPress = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowDirectionsModal(true);
  };

  const recenterMap = async () => {
    await Haptics.selectionAsync();
    if (hasValidLocation && mapRegion) {
      mapRef.current?.animateToRegion(mapRegion, 500);
    }
  };

  // Greeting with the signed-in user's name
  const [userName, setUserName] = useState("");
  useEffect(() => {
    Storage.getUserData()
      .then((u) => setUserName(u?.name || u?.username || ""))
      .catch(() => {});
  }, []);
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? t("home.greetingMorning") : hour < 17 ? t("home.greetingAfternoon") : t("home.greetingEvening");

  const isOffline =
    deviceData?.status === "offline" || deviceData?.status === "unknown";
  const statusColor = isOffline ? UI.danger : UI.success;
  const statusLabel =
    deviceData?.status === "online"
      ? t("device.online")
      : deviceData?.status === "offline"
      ? t("device.offline")
      : t("common.unknown");

  const batteryLevel = batteryInfo || 0;
  const batteryColor = isOffline
    ? UI.faint
    : batteryLevel > 50
    ? UI.success
    : batteryLevel > 20
    ? UI.warning
    : UI.danger;
  const batteryIcon = isOffline
    ? "battery-dead-outline"
    : batteryLevel > 70
    ? "battery-full"
    : batteryLevel > 20
    ? "battery-half"
    : "battery-dead";

  // Battery bar fills smoothly whenever the level changes
  const batteryAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(batteryAnim, {
      toValue: Math.min(batteryLevel, 100),
      duration: 900,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [batteryLevel, batteryAnim]);

  // Heartbeat on the Health shortcut (two quick beats, then rest)
  const heartbeat = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const beat = Animated.loop(
      Animated.sequence([
        Animated.timing(heartbeat, { toValue: 1.22, duration: 140, useNativeDriver: true }),
        Animated.timing(heartbeat, { toValue: 1, duration: 140, useNativeDriver: true }),
        Animated.timing(heartbeat, { toValue: 1.14, duration: 120, useNativeDriver: true }),
        Animated.timing(heartbeat, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.delay(1100),
      ])
    );
    beat.start();
    return () => beat.stop();
  }, [heartbeat]);

  // Shimmer for loading placeholders
  const shimmer = useLoop(1200, isInitialLoading);

  const mapTypeIcon = {
    standard: "map-outline",
    satellite: "earth-outline",
    hybrid: "layers-outline",
  }[mapType];

  const openDeviceSettings = () => {
    if (hasLoadedData && completeDeviceData) {
      navigation.navigate("WatchEditorScreen", {
        isNewDevice: false,
        deviceData: completeDeviceData,
      });
    }
  };

  const moreActions = [
    {
      key: "history",
      icon: "time-outline",
      label: t("home.locationHistory"),
      onPress: () => navigation.navigate("LocationHistoryScreen"),
    },
    {
      key: "geofences",
      icon: "shield-outline",
      label: t("home.geofences"),
      onPress: () => navigation.navigate("GeofenceTab"),
    },
    {
      key: "addGeofence",
      icon: "add-circle-outline",
      label: t("home.addGeofence"),
      onPress: () => navigation.navigate("AddGeofence"),
    },
    {
      key: "alarms",
      icon: "alarm-outline",
      label: t("home.viewAlarms"),
      onPress: () =>
        navigation.navigate("AlarmScreen", {
          deviceImei: deviceData?.deviceImei || "",
        }),
    },
    {
      key: "health",
      icon: "heart-outline",
      label: t("tabs.health"),
      onPress: () => navigation.navigate("HealthTab"),
    },
    {
      key: "device",
      icon: "watch-outline",
      label: t("home.deviceSettings"),
      onPress: openDeviceSettings,
    },
  ];

  const runMoreAction = (action) => {
    setShowMoreSheet(false);
    action.onPress();
  };

  const quickActions = [
    {
      key: "directions",
      icon: "navigate",
      label: t("home.directionsShort"),
      fg: UI.bg,
      bg: UI.ink,
      onPress: handleDirectionsPress,
      disabled: !hasValidLocation,
    },
    {
      key: "health",
      icon: "heart",
      label: t("tabs.health"),
      ...CATEGORY_COLORS.health,
      onPress: () => navigation.navigate("HealthTab"),
      beat: true,
    },
    {
      key: "history",
      icon: "time",
      label: t("home.locationHistory"),
      ...CATEGORY_COLORS.calls,
      onPress: () => navigation.navigate("LocationHistoryScreen"),
    },
    {
      key: "more",
      icon: "grid",
      label: t("home.more"),
      ...CATEGORY_COLORS.device,
      onPress: () => setShowMoreSheet(true),
    },
  ];

  const shimmerStyle = {
    opacity: shimmer.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.45, 1, 0.45] }),
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      <MapView
        ref={mapRef}
        style={[StyleSheet.absoluteFill, { opacity: isRefreshing ? 0.7 : 1 }]}
        region={hasValidLocation ? mapRegion : {
          latitude: 25.2048, // Default to UAE center when no location
          longitude: 55.2708,
          latitudeDelta: LATITUDE_DELTA * 5, // Wider view for default
          longitudeDelta: LONGITUDE_DELTA * 5,
        }}
        mapType={mapType}
        showsUserLocation={false}
        showsCompass={false}
        toolbarEnabled={false}
        mapPadding={{ top: insets.top + 90, right: 0, bottom: 280, left: 0 }}
      >
        {hasValidLocation && latitudeData && longitudeData ? (
          <Marker
            coordinate={{
              latitude: latitudeData,
              longitude: longitudeData,
            }}
            title={deviceData?.watchName || "Device"}
            description={
              lastUpdateTime
                ? `${t("home.lastUpdate")}: ${lastUpdateTime}`
                : undefined
            }
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={!isOffline}
          >
            <View style={styles.markerHalo}>
              <PulseRing size={34} color={UI.care} active={!isOffline} duration={2000} />
              <View
                style={[
                  styles.markerCore,
                  { backgroundColor: isOffline ? UI.faint : UI.ink },
                ]}
              >
                <Ionicons name="watch" size={16} color={UI.bg} />
              </View>
            </View>
          </Marker>
        ) : null}

        {showGeofences &&
          geofences.map((geofence) => (
            <Circle
              key={geofence.id}
              center={{
                latitude: geofence.latitude,
                longitude: geofence.longitude,
              }}
              radius={geofence.radius}
              fillColor="rgba(14, 147, 132, 0.10)"
              strokeColor="rgba(14, 147, 132, 0.6)"
              strokeWidth={2}
            />
          ))}

        {showHistory &&
          locationHistory.map((location, index) => (
            <Marker
              key={index}
              coordinate={{
                latitude: parseFloat(location.Latitude),
                longitude: parseFloat(location.Longitude),
              }}
              title={t("home.locationHistory")}
              description={moment.utc(location.Time).utcOffset(240).format("MMM DD, h:mm:ss A")}
              pinColor="purple"
            />
          ))}
      </MapView>

      {/* Soft fade from the top so the header reads clearly over the map */}
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(247,248,250,1)", "rgba(247,248,250,0.85)", "rgba(247,248,250,0)"]}
        style={[styles.topFade, { height: insets.top + 130 }]}
      />

      {/* Greeting header */}
      <FadeInView offset={-12} style={[styles.topBar, { top: insets.top + 10 }]} pointerEvents="box-none">
        <View style={styles.greetingBlock}>
          <Image
            source={require("../../assets/tapy-aman-watch-logo.png")}
            style={styles.brandLogo}
          />
          <Text style={styles.greetingText} numberOfLines={1}>
            {greeting}
            {userName ? <Text style={styles.greetingName}>{`, ${userName}`}</Text> : null}
          </Text>
        </View>
        <View style={styles.topActions}>
          <PressableScale
            style={styles.roundButton}
            onPress={() => navigation.navigate("HealthTab")}
            accessibilityLabel={t("tabs.health")}
          >
            <Animated.View style={{ transform: [{ scale: heartbeat }] }}>
              <Ionicons name="heart" size={20} color="#E11D48" />
            </Animated.View>
          </PressableScale>
          <PressableScale
            style={styles.roundButton}
            onPress={() => navigation.navigate("SettingsScreen")}
            accessibilityLabel="Settings"
          >
            <Ionicons name="settings-outline" size={20} color={UI.ink} />
          </PressableScale>
        </View>
      </FadeInView>

      {/* Map controls */}
      <FadeInView delay={160} offset={0} style={[styles.mapControls, { top: insets.top + 96 }]}>
        <PressableScale
          style={styles.roundButton}
          onPress={handleMapTypePress}
          accessibilityLabel={t("home.mapType")}
        >
          <Ionicons name={mapTypeIcon} size={20} color={UI.ink} />
        </PressableScale>
        <PressableScale
          style={styles.roundButton}
          onPress={recenterMap}
          disabled={!hasValidLocation}
          accessibilityLabel={t("home.recenter")}
        >
          <Ionicons name="locate-outline" size={20} color={UI.ink} />
        </PressableScale>
      </FadeInView>

      {!hasValidLocation && isInitialLoading && (
        <View style={styles.mapCenterLoader}>
          <ActivityIndicator size="small" color={UI.care} />
        </View>
      )}

      {/* Device card (compact) */}
      <FadeInView
        delay={100}
        offset={50}
        style={[styles.deviceCard, { bottom: Math.max(insets.bottom, 12) + 92 }]}
      >
        {isInitialLoading ? (
          <View style={styles.skeletonRow}>
            <Animated.View style={[styles.skeletonAvatar, shimmerStyle]} />
            <View style={styles.skeletonLines}>
              <Animated.View style={[styles.skeletonLine, { width: "55%" }, shimmerStyle]} />
              <Animated.View style={[styles.skeletonLine, { width: "35%" }, shimmerStyle]} />
            </View>
          </View>
        ) : (
          <>
            <Pressable
              style={styles.deviceRow}
              onPress={openDeviceSettings}
              accessibilityLabel={`${deviceData?.watchName || "Device"}, ${statusLabel}, ${batteryLevel}%`}
            >
              <View style={styles.avatar}>
                <Ionicons name="watch-outline" size={20} color={UI.bg} />
                <View style={styles.avatarDotWrap}>
                  <PulseRing size={12} color={statusColor} active={!isOffline} duration={2000} />
                  <View style={[styles.avatarDot, { backgroundColor: statusColor }]} />
                </View>
              </View>

              <View style={styles.deviceInfo}>
                <View style={styles.nameRow}>
                  <Text style={styles.deviceName} numberOfLines={1}>
                    {deviceData?.watchName || "Device"}
                  </Text>
                  <View style={[styles.liveBadge, { backgroundColor: isOffline ? UI.dangerSoft : UI.successSoft }]}>
                    <View style={styles.liveDotWrap}>
                      <PulseRing size={6} color={statusColor} active={!isOffline} duration={1400} />
                      <View style={[styles.liveDot, { backgroundColor: statusColor }]} />
                    </View>
                    <Text style={[styles.liveText, { color: statusColor }]}>
                      {isOffline ? statusLabel : t("home.live")}
                    </Text>
                  </View>
                </View>
                <View style={styles.metaRow}>
                  <Ionicons name="time-outline" size={12} color={UI.muted} />
                  <Text style={styles.metaText} numberOfLines={1}>
                    {hasValidLocation
                      ? `${t("home.lastUpdate")} ${lastUpdateTime || "-"}`
                      : t("home.noLocation")}
                  </Text>
                </View>
              </View>

              <View style={styles.batteryChip}>
                <View style={styles.batteryTop}>
                  <Ionicons name={batteryIcon} size={14} color={batteryColor} />
                  <Text style={[styles.batteryValue, { color: batteryColor }]}>
                    {batteryLevel ? `${batteryLevel}%` : "--"}
                  </Text>
                </View>
                <View style={styles.batteryTrack}>
                  <Animated.View
                    style={[
                      styles.batteryFill,
                      {
                        backgroundColor: batteryColor,
                        width: batteryAnim.interpolate({
                          inputRange: [0, 100],
                          outputRange: ["0%", "100%"],
                        }),
                      },
                    ]}
                  />
                </View>
              </View>
            </Pressable>

            <View style={styles.cardActions}>
              {quickActions.map((action, i) => (
                <FadeInView key={action.key} delay={240 + i * 60} style={styles.actionCell}>
                  <PressableScale
                    onPress={action.onPress}
                    disabled={action.disabled}
                    style={styles.actionButton}
                    accessibilityLabel={action.label}
                  >
                    <View style={[styles.actionCircle, { backgroundColor: action.bg }]}>
                      <Animated.View style={action.beat ? { transform: [{ scale: heartbeat }] } : null}>
                        <Ionicons name={action.icon} size={18} color={action.fg} />
                      </Animated.View>
                    </View>
                    <Text style={styles.actionLabel} numberOfLines={1}>
                      {action.label}
                    </Text>
                  </PressableScale>
                </FadeInView>
              ))}
            </View>
          </>
        )}
      </FadeInView>

      {/* More actions sheet */}
      <Modal
        visible={showMoreSheet}
        transparent
        animationType="slide"
        onRequestClose={() => setShowMoreSheet(false)}
      >
        <Pressable style={styles.sheetOverlay} onPress={() => setShowMoreSheet(false)}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{t("home.quickActions")}</Text>
            <View style={styles.actionGrid}>
              {moreActions.map((action, i) => {
                const tone = CATEGORY_COLORS[ACTION_TONE[action.key] || "device"];
                return (
                  <FadeInView key={action.key} delay={80 + i * 60} style={styles.actionTile}>
                    <PressableScale onPress={() => runMoreAction(action)}>
                      <View style={[styles.actionTileIcon, { backgroundColor: tone.bg }]}>
                        <Ionicons name={action.icon} size={22} color={tone.fg} />
                      </View>
                      <Text style={styles.actionTileLabel} numberOfLines={2}>
                        {action.label}
                      </Text>
                    </PressableScale>
                  </FadeInView>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Directions sheet */}
      <Modal
        visible={showDirectionsModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowDirectionsModal(false)}
      >
        <Pressable style={styles.sheetOverlay} onPress={() => setShowDirectionsModal(false)}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{t("home.getDirections")}</Text>

            {[
              {
                key: "default",
                icon: Platform.OS === "ios" ? "apple" : "map",
                label:
                  Platform.OS === "ios"
                    ? t("home.openInAppleMaps")
                    : t("home.openInDefaultMaps"),
                onPress: openInMaps,
              },
              {
                key: "google",
                icon: "map",
                label: t("home.openInGoogleMaps"),
                onPress: openInGoogleMaps,
              },
            ].map((option, i) => (
              <FadeInView key={option.key} delay={80 + i * 60}>
                <PressableScale
                  scaleTo={0.98}
                  style={styles.listRow}
                  onPress={() => {
                    option.onPress();
                    setShowDirectionsModal(false);
                  }}
                >
                  <View style={styles.listIcon}>
                    <MaterialIcons name={option.icon} size={20} color={UI.ink} />
                  </View>
                  <Text style={styles.listText}>{option.label}</Text>
                  <Ionicons
                    name={isRTL ? "chevron-back" : "chevron-forward"}
                    size={18}
                    color={UI.faint}
                  />
                </PressableScale>
              </FadeInView>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

// Category color for each "More" action
const ACTION_TONE = {
  history: "calls",
  geofences: "safety",
  addGeofence: "safety",
  alarms: "reminders",
  health: "health",
  device: "device",
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: UI.canvas,
  },

  // Header
  topFade: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  topBar: {
    position: "absolute",
    left: 20,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  greetingBlock: {
    flex: 1,
    marginEnd: 12,
  },
  brandLogo: {
    width: 108,
    height: 23,
    resizeMode: "contain",
    tintColor: UI.ink,
    alignSelf: "flex-start",
  },
  greetingText: {
    marginTop: 6,
    fontFamily: "Tajawal-Medium",
    fontSize: 15,
    color: UI.muted,
    textAlign: "left",
  },
  greetingName: {
    fontFamily: "Tajawal-Bold",
    color: UI.ink,
  },
  roundButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
    ...SHADOW_SM,
  },
  mapControls: {
    position: "absolute",
    end: 16,
    gap: 10,
  },
  mapCenterLoader: {
    position: "absolute",
    top: "40%",
    alignSelf: "center",
    padding: 12,
    borderRadius: 24,
    backgroundColor: UI.bg,
    ...SHADOW_SM,
  },

  // Map marker
  markerHalo: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
  },
  markerCore: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 3,
    borderColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
  },

  // Device card
  deviceCard: {
    position: "absolute",
    left: 14,
    right: 14,
    padding: 16,
    borderRadius: 28,
    backgroundColor: UI.bg,
    ...SHADOW,
  },
  skeletonRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  skeletonAvatar: {
    width: 50,
    height: 50,
    borderRadius: 17,
    backgroundColor: UI.fill,
  },
  skeletonLines: {
    flex: 1,
    marginStart: 12,
    gap: 8,
  },
  skeletonLine: {
    height: 12,
    borderRadius: 6,
    backgroundColor: UI.fill,
  },
  skeletonBlock: {
    height: 64,
    marginTop: 14,
    borderRadius: 16,
    backgroundColor: UI.fill,
  },
  deviceRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 17,
    backgroundColor: UI.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarDotWrap: {
    position: "absolute",
    top: -2,
    end: -2,
    width: 14,
    height: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2.5,
    borderColor: UI.bg,
  },
  deviceInfo: {
    flex: 1,
    marginHorizontal: 12,
    alignItems: "flex-start",
  },
  deviceName: {
    fontFamily: "Tajawal-Bold",
    fontSize: 18,
    color: UI.ink,
    textAlign: "left",
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  liveDotWrap: {
    width: 7,
    height: 7,
    marginEnd: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  liveText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 11.5,
    letterSpacing: 0.4,
  },
  statsRow: {
    flexDirection: "row",
    marginTop: 14,
    padding: 12,
    borderRadius: 18,
    backgroundColor: UI.canvas,
  },
  statCell: {
    flex: 1,
    paddingHorizontal: 4,
  },
  statCellDivider: {
    borderStartWidth: 1,
    borderStartColor: UI.line,
    paddingStart: 12,
  },
  statHead: {
    flexDirection: "row",
    alignItems: "center",
  },
  statLabel: {
    marginStart: 5,
    fontFamily: "Tajawal-Medium",
    fontSize: 12,
    color: UI.muted,
  },
  statValue: {
    marginTop: 2,
    fontFamily: "Tajawal-Bold",
    fontSize: 16,
    color: UI.ink,
    textAlign: "left",
  },
  batteryTrack: {
    marginTop: 6,
    height: 5,
    borderRadius: 3,
    backgroundColor: UI.line,
    overflow: "hidden",
  },
  batteryFill: {
    height: "100%",
    borderRadius: 3,
  },
  cardActions: {
    flexDirection: "row",
    marginTop: 14,
  },
  actionCell: {
    flex: 1,
  },
  actionButton: {
    alignItems: "center",
  },
  actionCircle: {
    width: 50,
    height: 50,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: {
    marginTop: 6,
    fontFamily: "Tajawal-Medium",
    fontSize: 11.5,
    color: UI.inkSoft,
  },

  // Bottom sheets
  sheetOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(17, 17, 20, 0.35)",
  },
  sheet: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: UI.bg,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: UI.line,
    alignSelf: "center",
    marginBottom: 16,
  },
  sheetTitle: {
    fontFamily: "Tajawal-Bold",
    fontSize: 19,
    color: UI.ink,
    marginBottom: 16,
    textAlign: "left",
  },
  actionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginHorizontal: -5,
  },
  actionTile: {
    width: "33.33%",
    padding: 5,
  },
  actionTileIcon: {
    width: "100%",
    height: 64,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  actionTileLabel: {
    marginTop: 6,
    marginBottom: 8,
    fontFamily: "Tajawal-Medium",
    fontSize: 12,
    lineHeight: 15,
    color: UI.inkSoft,
    textAlign: "center",
  },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 16,
    backgroundColor: UI.fill,
    marginBottom: 10,
  },
  listIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  listText: {
    flex: 1,
    marginStart: 12,
    fontFamily: "Tajawal-Bold",
    fontSize: 15,
    color: UI.ink,
    textAlign: "left",
  },

  topActions: { flexDirection: "row", gap: 10 },

  // ---- Compact device card ----
  deviceCard: {
    position: "absolute",
    left: 14,
    right: 14,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    borderRadius: 24,
    backgroundColor: UI.bg,
    ...SHADOW,
  },
  skeletonAvatar: { width: 42, height: 42, borderRadius: 14, backgroundColor: UI.fill },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: UI.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarDotWrap: {
    position: "absolute",
    top: -2,
    end: -2,
    width: 12,
    height: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: UI.bg },
  deviceInfo: { flex: 1, marginHorizontal: 10 },
  nameRow: { flexDirection: "row", alignItems: "center" },
  deviceName: {
    flexShrink: 1,
    fontFamily: "Tajawal-Bold",
    fontSize: 16,
    color: UI.ink,
    textAlign: "left",
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    marginStart: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  liveDotWrap: { width: 6, height: 6, marginEnd: 4, alignItems: "center", justifyContent: "center" },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  liveText: { fontFamily: "Tajawal-Bold", fontSize: 10.5, letterSpacing: 0.3 },
  metaRow: { flexDirection: "row", alignItems: "center", marginTop: 2 },
  metaText: {
    flexShrink: 1,
    marginStart: 4,
    fontFamily: "Tajawal-Regular",
    fontSize: 12,
    color: UI.muted,
    textAlign: "left",
  },
  batteryChip: {
    alignItems: "flex-end",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: UI.canvas,
  },
  batteryTop: { flexDirection: "row", alignItems: "center" },
  batteryValue: { marginStart: 3, fontFamily: "Tajawal-Bold", fontSize: 13 },
  batteryTrack: {
    marginTop: 4,
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: UI.line,
    overflow: "hidden",
  },
  batteryFill: { height: "100%", borderRadius: 2 },
  cardActions: {
    flexDirection: "row",
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: UI.line,
  },
  actionCell: { flex: 1 },
  actionButton: { alignItems: "center" },
  actionCircle: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: {
    marginTop: 4,
    fontFamily: "Tajawal-Medium",
    fontSize: 11,
    color: UI.inkSoft,
  },
});
