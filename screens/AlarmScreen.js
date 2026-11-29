import { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Dimensions,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { GlobalColors } from "../styles/global";
import { SharedHeader } from "../components/SharedHeader";
import * as Haptics from "expo-haptics";
import { useNavigation, useRoute } from "@react-navigation/native";
import Storage from "../utils/storage";
import { getAllCustomAlarms } from "../services/api"; // Changed from getActiveCustomAlarms
import { useLanguage } from "../context/LanguageContext";

const { width } = Dimensions.get("window");

export const AlarmScreen = () => {
  const route = useRoute();
  const navigation = useNavigation();
  const { t } = useLanguage();
  const [alarms, setAlarms] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [selectedDevice, setSelectedDevice] = useState(null);

  useEffect(() => {
    loadSelectedDevice();
  }, []);

  useEffect(() => {
    if (selectedDevice?.device_id) {
      loadAllCustomAlarms();
    }
  }, [selectedDevice]);

  const loadSelectedDevice = async () => {
    try {
      setIsLoading(true);
      setError(null);

      const rawDevice = await Storage.getItem("selectedDevice");
      let device = null;

      if (rawDevice && typeof rawDevice === "object") {
        device = rawDevice;
      } else if (rawDevice && typeof rawDevice === "string") {
        try {
          device = JSON.parse(rawDevice);
        } catch (parseError) {
          await Storage.removeItem("selectedDevice");
        }
      }

      if (!device || !device.device_id) {
        const defaultDeviceUid = await Storage.getDefaultDevice();
        const userData = await Storage.getUserData();

        if (!userData?.devices?.length) {
          throw new Error(t('alarms.noDevicesAvailable'));
        }

        if (defaultDeviceUid) {
          device = userData.devices.find(
            (item) => String(item.uid) === String(defaultDeviceUid)
          );
        }

        if (!device) {
          device = userData.devices[0];
        }

        if (!device?.device_id) {
          throw new Error(t('alarms.noValidDevice'));
        }

        device = {
          ...device,
          device_id: String(device.device_id),
          device_name: device.device_name || t('alarms.defaultDevice'),
          uid: device.uid || userData.uid,
        };

        await Storage.setItem("selectedDevice", device);
        await Storage.setDefaultDevice(device.uid);
      }
      setSelectedDevice(device);
    } catch (error) {
      setError(error.message || t('alarms.loadDeviceError'));
      setSelectedDevice(null);
    } finally {
      setIsLoading(false);
    }
  };

  const loadAllCustomAlarms = async () => {
    try {
      setIsRefreshing(true);
      setError(null);

      if (!selectedDevice || !selectedDevice.device_id) {
        setError(t('alarms.noDeviceSelected'));
        setAlarms([]);
        return;
      }

      // Use the same API as WatchEditorScreen
      const response = await getAllCustomAlarms(selectedDevice.device_id, {
        skip: 0,
        len: 2147483647,
      });

      console.log("AlarmScreen: API Response:", response.data);

      const alarmData = response.data?.data?.list || [];

      setAlarms(
        alarmData.map((alarm) => ({
          uid: alarm.uid,
          imei: alarm.imei,
          text: alarm.text || t('alarms.customAlarm'),
          reminder_time: alarm.reminder_time,
          is_checked: alarm.is_checked,
          create_at: alarm.create_at,
        }))
      );
    } catch (error) {
      console.error("AlarmScreen: Error loading alarms:", error);
      setError(error.message || t('alarms.loadAlarmsError'));
      setAlarms([]);
    } finally {
      setIsRefreshing(false);
      setIsLoading(false);
    }
  };

  const handleRefresh = async () => {
    Haptics.selectionAsync();
    await loadAllCustomAlarms();
  };

  const getAlarmIcon = () => {
    return "notifications-active";
  };

  const getAlarmColor = (isChecked) => {
    return isChecked ? GlobalColors.primary : GlobalColors.mediumGrey;
  };

  const formatReminderTime = (reminderTime) => {
    if (!reminderTime) return t('alarms.noTimeSpecified');
    try {
      const date = new Date(reminderTime);
      return date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
    } catch (error) {
      return t('alarms.invalidTime');
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return "";
    try {
      const date = new Date(dateString);
      return date.toLocaleDateString();
    } catch (error) {
      return "";
    }
  };

  return (
    <View
      style={[styles.container, { backgroundColor: GlobalColors.background }]}
    >
      <SharedHeader
        title={t('alarms.title')}
        showBackButton
        onBackPress={() => {
          Haptics.selectionAsync();
          navigation.goBack();
        }}
        rightIcon="refresh"
        onRightPress={handleRefresh}
      />

      {isLoading && !isRefreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={GlobalColors.primary} />
        </View>
      ) : error ? (
        <View style={styles.errorContainer}>
          <Text style={[styles.errorText, { color: GlobalColors.mediumGrey }]}>
            {error}
          </Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={loadAllCustomAlarms}
          >
            <Text style={styles.retryButtonText}>{t('alarms.tryAgain')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.selectDeviceButton}
            onPress={() => navigation.navigate("AddedDeviceListScreen")}
          >
            <Text style={styles.selectDeviceButtonText}>{t('alarms.selectDevice')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              colors={[GlobalColors.primary]}
            />
          }
        >
          {/* {selectedDevice && (
            <Text style={[styles.deviceInfo, { color: GlobalColors.darkGrey }]}>
              Device: {selectedDevice.device_name} ({selectedDevice.device_id})
            </Text>
          )} */}

          {alarms.length > 0 ? (
            alarms.map((alarm, index) => (
              <View
                key={alarm.uid || index}
                style={[styles.alarmCard, { backgroundColor: "white" }]}
              >
                <View
                  style={[
                    styles.alarmIconContainer,
                    {
                      backgroundColor: `${getAlarmColor(alarm.is_checked)}20`,
                    },
                  ]}
                >
                  <MaterialIcons
                    name={getAlarmIcon()}
                    size={24}
                    color={getAlarmColor(alarm.is_checked)}
                  />
                </View>
                <View style={styles.alarmContent}>
                  <Text
                    style={[
                      styles.alarmName,
                      {
                        color: alarm.is_checked
                          ? GlobalColors.darkGrey
                          : GlobalColors.mediumGrey,
                      },
                    ]}
                  >
                    {alarm.text}
                  </Text>
                  <Text
                    style={[
                      styles.alarmTime,
                      { color: GlobalColors.mediumGrey },
                    ]}
                  >
                    {t('alarms.time')} {formatReminderTime(alarm.reminder_time)}
                  </Text>
                  <Text
                    style={[
                      styles.alarmDate,
                      { color: GlobalColors.mediumGrey },
                    ]}
                  >
                    {t('alarms.created')} {formatDate(alarm.create_at)}
                  </Text>
                  <Text
                    style={[
                      styles.alarmStatus,
                      {
                        color: alarm.is_checked
                          ? GlobalColors.success
                          : GlobalColors.mediumGrey,
                      },
                    ]}
                  >
                    {alarm.is_checked ? `✓ ${t('alarms.active')}` : `✗ ${t('alarms.inactive')}`}
                  </Text>
                </View>
              </View>
            ))
          ) : (
            <View style={styles.emptyContainer}>
              <MaterialIcons
                name="notifications-none"
                size={48}
                color={GlobalColors.mediumGrey}
              />
              <Text
                style={[styles.emptyText, { color: GlobalColors.mediumGrey }]}
              >
                {t('alarms.noAlarms')}
              </Text>
              <TouchableOpacity
                style={styles.refreshButton}
                onPress={handleRefresh}
              >
                <Text style={styles.refreshButtonText}>{t('alarms.refresh')}</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    minHeight: "100%",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  errorContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    gap: 16,
  },
  errorText: {
    fontSize: 16,
    fontFamily: "Tajawal-Medium",
    textAlign: "center",
    marginBottom: 8,
  },
  retryButton: {
    backgroundColor: GlobalColors.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  retryButtonText: {
    color: "white",
    fontSize: 16,
    fontFamily: "Tajawal-Bold",
  },
  selectDeviceButton: {
    backgroundColor: GlobalColors.secondary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  selectDeviceButtonText: {
    color: "white",
    fontSize: 16,
    fontFamily: "Tajawal-Bold",
  },
  deviceInfo: {
    fontSize: 14,
    fontFamily: "Tajawal-Medium",
    marginBottom: 16,
    textAlign: "center",
  },
  alarmCard: {
    flexDirection: "row",
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 1.41,
  },
  alarmIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
    marginEnd: 16,
  },
  alarmContent: {
    flex: 1,
  },
  alarmName: {
    fontSize: 16,
    fontFamily: "Tajawal-Bold",
    marginBottom: 4,
    textAlign: "left",
  },
  alarmTime: {
    fontSize: 14,
    fontFamily: "Tajawal-Regular",
    marginBottom: 2,
    textAlign: "left",
  },
  alarmDate: {
    fontSize: 12,
    fontFamily: "Tajawal-Regular",
    marginBottom: 4,
    opacity: 0.7,
    textAlign: "left",
  },
  alarmStatus: {
    fontSize: 14,
    fontFamily: "Tajawal-Bold",
    textAlign: "left",
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 100,
    gap: 16,
  },
  emptyText: {
    fontSize: 16,
    fontFamily: "Tajawal-Medium",
    textAlign: "center",
  },
  refreshButton: {
    backgroundColor: GlobalColors.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  refreshButtonText: {
    color: "white",
    fontSize: 16,
    fontFamily: "Tajawal-Bold",
  },
});
