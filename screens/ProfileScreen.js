import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { GlobalColors } from "../styles/global";
import { getUser } from "../services/api";
import { SharedHeader } from "../components/SharedHeader";
import CustomButton from "../components/CustomButton";
import { useNavigation } from "@react-navigation/native";
import Storage from "../utils/storage";
import { useLanguage } from "../context/LanguageContext";

export const ProfileScreen = () => {
  const navigation = useNavigation();
  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { t } = useLanguage();

  useEffect(() => {
    fetchProfileData();
  }, []);

  const fetchProfileData = async () => {
    try {
      setLoading(true);
      setError(null);

      const rawUserData = await Storage.getItem("loginUserData");
      if (!rawUserData) throw new Error("Missing user information");

      let userData;
      if (typeof rawUserData === "string") {
        try {
          userData = JSON.parse(rawUserData);
        } catch {
          throw new Error("Invalid user data format");
        }
      } else {
        userData = rawUserData;
      }

      if (!userData.uid) throw new Error("User ID not found");

      const response = await getUser(userData.uid);
      const userProfile =
        Array.isArray(response.data) && response.data.length > 0
          ? response.data[0]
          : response.data;

      if (!userProfile) throw new Error("No valid user data received");

      setProfileData(userProfile);
      await Storage.setItem("userProfileData", JSON.stringify(userProfile));
    } catch (error) {
      setError(error.message);
      setProfileData(null);
      Alert.alert("Error", "Failed to load profile data: " + error.message, [
        { text: "Retry", onPress: fetchProfileData },
        { text: "OK" },
      ]);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: GlobalColors.background }]}>
        <SharedHeader
          title={t('profile.title')}
          showBackButton
          onBackPress={() => navigation.goBack()}
        />
        <View style={[styles.loadingContainer, { backgroundColor: GlobalColors.background }]}>
          <ActivityIndicator size="large" color={GlobalColors.primary} />
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.container, { backgroundColor: GlobalColors.background }]}>
        <SharedHeader
          title={t('profile.title')}
          showBackButton
          onBackPress={() => navigation.goBack()}
        />
        <View style={[styles.errorContainer, { backgroundColor: GlobalColors.background }]}>
          <Text style={[styles.errorText, { color: GlobalColors.text }]}>
            {t('profile.failedToLoad')}: {error}
          </Text>
          <CustomButton
            title={t('profile.retry')}
            pressHandler={fetchProfileData}
            style={styles.retryButton}
          />
        </View>
      </View>
    );
  }

  const getStatusTranslation = (status) => {
    if (!status) return "-";
    const statusLower = status.toLowerCase();
    if (statusLower === "online") return t('device.online');
    if (statusLower === "offline") return t('device.offline');
    return t('common.unknown');
  };

  const renderInfoItem = (icon, label, value) => (
    <View style={[styles.infoItem, { backgroundColor: GlobalColors.surface }]}>
      <View style={styles.infoLabel}>
        <MaterialIcons name={icon} size={24} color={GlobalColors.primary} />
        <Text style={[styles.label, { color: GlobalColors.text }]}>{label}</Text>
      </View>
      <Text style={[styles.value, { color: GlobalColors.text }]}>
        {value || "-"}
      </Text>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: GlobalColors.background }]}>
      <SharedHeader
        title={t('profile.title')}
        showBackButton
        onBackPress={() => navigation.goBack()}
      />
      <ScrollView
        style={[styles.scrollView, { backgroundColor: GlobalColors.background }]}
        contentContainerStyle={styles.content}
      >
        <View style={styles.content}>
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: GlobalColors.text }]}>
              {t('profile.personalInformation')}
            </Text>
            {renderInfoItem("person", t('profile.fullName'), profileData?.name)}
            {renderInfoItem("email", t('profile.email'), profileData?.email)}
            {renderInfoItem("verified-user", t('profile.username'), profileData?.username)}
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: GlobalColors.text }]}>
              {t('profile.deviceDetails')}
            </Text>
            {Array.isArray(profileData?.devices) && profileData.devices.length > 0 ? (
              profileData.devices.map((device, index) => (
                <View key={index} style={styles.deviceSection}>
                  {renderInfoItem("watch", t('profile.deviceName'), device.device_name)}
                  {renderInfoItem("pin", t('profile.imei'), device.device_id)}
                  {renderInfoItem(
                    "battery-full",
                    t('profile.battery'),
                    device.battery_percentage ? `${device.battery_percentage}%` : "-"
                  )}
                  {renderInfoItem("power", t('profile.status'), getStatusTranslation(device.status))}
                  {renderInfoItem(
                    "calendar-today",
                    t('profile.lastActive'),
                    device.last_active
                      ? new Date(device.last_active).toLocaleDateString()
                      : "-"
                  )}
                </View>
              ))
            ) : (
              <Text style={[styles.noDevices, { color: GlobalColors.text }]}>
                {t('profile.noDevicesConnected')}
              </Text>
            )}
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: GlobalColors.text }]}>
              {t('profile.accountDetails')}
            </Text>
            {renderInfoItem(
              "calendar-today",
              t('profile.created'),
              profileData?.created_at
                ? new Date(profileData.created_at).toLocaleDateString()
                : "-"
            )}
            {renderInfoItem(
              "devices",
              t('profile.connectedDevices'),
              Array.isArray(profileData?.devices)
                ? profileData.devices.length.toString()
                : "0"
            )}
          </View>
        </View>
      </ScrollView>
      <View style={styles.editProfileContainer}>
        <CustomButton
          title={t('profile.editProfile')}
          pressHandler={() => navigation.navigate("EditProfileScreen")}
          disabled={false}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
  errorContainer: { flex: 1, justifyContent: "center", alignItems: "center", padding: 16 },
  errorText: { 
    fontSize: 16, 
    fontFamily: "Tajawal-Regular", 
    textAlign: "center", 
    marginBottom: 16,
    lineHeight: Platform.OS === 'ios' ? 24 : 20,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 2 : 0,
  },
  retryButton: { width: "50%" },
  scrollView: { flex: 1 },
  content: { padding: 16 },
  section: { marginBottom: 24 },
  sectionTitle: { 
    fontSize: 18, 
    fontFamily: "Tajawal-Bold", 
    marginBottom: 12,
    lineHeight: Platform.OS === 'ios' ? 28 : 24,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 3 : 0,
  },
  deviceSection: { marginBottom: 16 },
  infoItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
  },
  infoLabel: { flexDirection: "row", alignItems: "center" },
  label: { 
    marginStart: 12, 
    fontSize: 16, 
    fontFamily: "Tajawal-Medium",
    lineHeight: Platform.OS === 'ios' ? 24 : 20,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 2 : 0,
  },
  value: { 
    fontSize: 16, 
    fontFamily: "Tajawal-Regular",
    lineHeight: Platform.OS === 'ios' ? 24 : 20,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 2 : 0,
  },
  noDevices: { 
    fontSize: 16, 
    fontFamily: "Tajawal-Regular", 
    textAlign: "center", 
    marginTop: 8,
    lineHeight: Platform.OS === 'ios' ? 24 : 20,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 2 : 0,
  },
  editProfileContainer: { paddingBottom: 20, paddingHorizontal: 16 },
});
