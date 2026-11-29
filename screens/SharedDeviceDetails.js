import { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Dimensions,
  TouchableOpacity,
  Alert,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { GlobalColors } from "../styles/global";
import { SharedHeader } from "../components/SharedHeader";
import * as Haptics from "expo-haptics";
import { useNavigation } from "@react-navigation/native";
import Storage from "../utils/storage";
import { getSharedDevice, deleteSharedDevice } from "../services/api";
import { useLanguage } from "../context/LanguageContext";

const { width } = Dimensions.get("window");

export const SharedDeviceDetails = ({ route }) => {
  const navigation = useNavigation();
  const { t, isRTL } = useLanguage();
  const [alarms, setAlarms] = useState([]);
  const [sharedMembers, setSharedMembers] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [selectedDevice, setSelectedDevice] = useState(null);

  useEffect(() => {
    // Get device from navigation params
    if (route.params?.device) {
      setSelectedDevice(route.params.device);
    } else {
      // Fallback to storage if no params (optional)
      loadSelectedDevice();
    }
  }, [route.params]);

  // Simplify loadSelectedDevice since we're getting device from params
  const loadSelectedDevice = async () => {
    try {
      setIsLoading(true);
      const rawDevice = await Storage.getItem("selectedDevice");

      let device = null;
      if (rawDevice && typeof rawDevice === "object") {
        device = rawDevice;
      } else if (rawDevice && typeof rawDevice === "string") {
        try {
          device = JSON.parse(rawDevice);
        } catch (parseError) {
          console.error("Error parsing device:", parseError);
        }
      }

      if (device) {
        setSelectedDevice(device);
      } else {
        setError("No device selected. Please select a device first.");
      }
    } catch (error) {
      setError("Failed to load device.");
      console.error("Error loading device:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedDevice?.device_id) {
      loadAllCustomAlarms();
      loadSharedMembers();
    }
  }, [selectedDevice]);

  const loadSharedMembers = async () => {
    try {
      setIsLoading(true);
      setError(null);

      if (!selectedDevice || !selectedDevice.device_id) {
        setError("No device selected.");
        setSharedMembers([]);
        return;
      }

      // Call the shared devices API
      const response = await getSharedDevice();
      const deviceData = response.data?.devices || [];

      // Find the current device using the device_id from navigation params
      const currentDevice = deviceData.find(
        (device) =>
          String(device.device_id) === String(selectedDevice.device_id)
      );

      // Get shared members from the correct device
      const memberData =
        currentDevice?.shareds?.map((item) => ({
          email: item.email,
          uid: item.shared_uid,
        })) || [];

      setSharedMembers(memberData);
    } catch (error) {
      setError(error.message || "Failed to load shared members.");
      setSharedMembers([]);
    } finally {
      setIsLoading(false);
    }
  };

  const loadAllCustomAlarms = async () => {
    try {
      setIsLoading(true);
      setIsRefreshing(true);
      setError(null);

      if (!selectedDevice || !selectedDevice.device_id) {
        setError("No device selected. Please select a device in Device List.");
        setAlarms([]);
        return;
      }
    } catch (error) {
      setError(
        error.message || "Failed to load alarms for the selected device."
      );
      setAlarms([]);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  const handleRemoveSharedMember = async (memberUid) => {
    Alert.alert(
      t('sharedDeviceDetails.removeSharedMember'),
      t('sharedDeviceDetails.removeConfirmMessage'),
      [
        {
          text: t('common.cancel'),
          style: "cancel",
        },
        {
          text: t('sharedDeviceDetails.remove'),
          style: "destructive",
          onPress: async () => {
            try {
              await deleteSharedDevice(memberUid); // This should use shared_uid
              const updatedSharedMembers = sharedMembers.filter(
                (member) => String(member.uid) !== String(memberUid)
              );
              setSharedMembers(updatedSharedMembers);
              Alert.alert(t('common.success'), t('sharedDeviceDetails.removeSuccess'));
            } catch (error) {
              Alert.alert(
                t('common.error'),
                error.message || t('sharedDeviceDetails.removeFailed')
              );
            }
          },
        },
      ]
    );
  };

  const getAlarmIcon = () => {
    return "notifications-active";
  };

  const getAlarmColor = () => {
    return GlobalColors.primary;
  };

  const formatReminderTime = (reminderTime) => {
    if (!reminderTime) return "No time specified";
    try {
      const date = new Date(reminderTime);
      return date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (error) {
      return (
        reminderTime.split("T")[1]?.split(":").slice(0, 2).join(":") ||
        "Invalid time"
      );
    }
  };

  return (
    <View
      style={[styles.container, { backgroundColor: GlobalColors.background }]}
    >
      <SharedHeader
        title={t('sharedDeviceDetails.title')}
        showBackButton
        onBackPress={() => {
          Haptics.selectionAsync();
          navigation.goBack();
        }}
        rightIcon="refresh"
        onRightPress={async () => {
          Haptics.selectionAsync();
          await loadSelectedDevice();
        }}
      />

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={GlobalColors.primary} />
        </View>
      ) : error ? (
        <View style={styles.errorContainer}>
          <Text style={[styles.errorText, { color: GlobalColors.darkGrey }]}>
            {error}
          </Text>
          <TouchableOpacity
            style={styles.selectDeviceButton}
            onPress={() => navigation.navigate("AddedDeviceListScreen")}
          >
            <Text style={styles.selectDeviceButtonText}>{t('sharedDeviceDetails.selectDevice')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Shared Members Section */}
          <Text style={[styles.sectionTitle, { textAlign: isRTL ? "left" : "left",color: GlobalColors.darkGrey }]}>
            {t('sharedDeviceDetails.sharedMembers')}
          </Text>
          {sharedMembers.length > 0 ? (
            sharedMembers.map((member, index) => (
              <View
                key={member.uid || index}
                style={[styles.sharedMemberCard, { backgroundColor: "white" }]}
              >
                <View style={styles.sharedMemberContent}>
                  <Text
                    style={[
                      styles.sharedMemberEmail,
                      { color: GlobalColors.darkGrey },
                    ]}
                  >
                    {member.email}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.removeButton}
                  onPress={() => handleRemoveSharedMember(member.uid)}
                >
                  <MaterialIcons
                    name="delete-outline"
                    size={24}
                    color={GlobalColors.error}
                  />
                  <Text style={styles.removeButtonText}>{t('sharedDeviceDetails.remove')}</Text>
                </TouchableOpacity>
              </View>
            ))
          ) : (
            <View style={styles.emptyContainer}>
              <MaterialIcons
                name="person-outline"
                size={48}
                color={GlobalColors.mediumGrey}
              />
              <Text
                style={[styles.emptyText, { color: GlobalColors.darkGrey }]}
              >
                {t('sharedDeviceDetails.noSharedMembers')}
              </Text>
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
  },
  errorText: {
    fontSize: 16,
    fontFamily: "Tajawal-Medium",
    textAlign: "center",
    marginBottom: 16,
  },
  selectDeviceButton: {
    backgroundColor: GlobalColors.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  selectDeviceButtonText: {
    color: "white",
    fontSize: 16,
    fontFamily: "Tajawal-Bold",
    textAlign: "center",
  },
  deviceInfo: {
    fontSize: 16,
    fontFamily: "Tajawal-Medium",
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 20,
    fontFamily: "Tajawal-Bold",
    marginBottom: 12,
    marginTop: 16,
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
    marginRight: 16,
  },
  alarmContent: {
    flex: 1,
  },
  alarmName: {
    fontSize: 16,
    fontFamily: "Tajawal-Bold",
    marginBottom: 4,
  },
  alarmTime: {
    fontSize: 14,
    fontFamily: "Tajawal-Regular",
    marginBottom: 4,
  },
  alarmStatus: {
    fontSize: 14,
    fontFamily: "Tajawal-Regular",
  },
  sharedMemberCard: {
    flexDirection: "row",
    padding: 16,
    borderRadius: 16,
    marginBottom: 12,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 1.41,
    alignItems: "center",
    justifyContent: "space-between",
  },
  sharedMemberContent: {
    flex: 1,
  },
  sharedMemberEmail: {
    fontSize: 16,
    fontFamily: "Tajawal-Bold",
    marginBottom: 4,
  },
  removeButton: {
    flexDirection: "row",
    alignItems: "center",
    padding: 8,
    borderRadius: 8,
    backgroundColor: GlobalColors.error + "15",
  },
  removeButtonText: {
    marginStart: 4,
    fontSize: 14,
    fontFamily: "Tajawal-Medium",
    color: GlobalColors.error,
  },
  emptyContainer: {
    justifyContent: "center",
    alignItems: "center",
    marginTop: 20,
    marginBottom: 20,
  },
  emptyText: {
    fontSize: 16,
    fontFamily: "Tajawal-Medium",
    marginTop: 16,
    textAlign: "center",
  },
});
