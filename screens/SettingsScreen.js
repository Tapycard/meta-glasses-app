import { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Switch,
  I18nManager,
  Platform,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { GlobalColors } from "../styles/global";
import Storage from "../utils/storage";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { useSettings } from "../context/SettingsContext";
import { useLanguage } from "../context/LanguageContext";
import { SharedHeader } from "../components/SharedHeader";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import * as Location from "expo-location";
import { DeviceAPI, getUser, removeUser, logout } from "../services/api";
import { getPersistentDeviceFingerprint, getDeviceInfo } from "../utils/deviceIdentifier";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Clipboard } from "react-native";
import messaging from "@react-native-firebase/messaging";
import Toast from "react-native-toast-message";
import { IS_TEST_BUILD } from "../components/TestBuildBanner";

export const SettingsScreen = () => {
  const navigation = useNavigation();
  const [watchData, setWatchData] = useState(null);
  const { settings, toggleSetting } = useSettings();
  const { currentLanguage, changeLanguage, t, isRTL } = useLanguage();
  const [userProfile, setUserProfile] = useState(null);
  const [deviceDetails, setDeviceDetails] = useState(null);
  const [fcmToken, setFcmToken] = useState(null);
  const [deviceInfo, setDeviceInfo] = useState(null);

  useEffect(() => {
    loadUserAndDeviceData();
    getFCMToken();
    loadDeviceInfo();
  }, []);

  const loadDeviceInfo = async () => {
    try {
      const info = await getDeviceInfo();
      setDeviceInfo(info);
    } catch (error) {
      console.error("Error loading device info:", error);
    }
  };

  const getFCMToken = async () => {
    try {
      let token = await AsyncStorage.getItem("fcm_token");
      
      // If no token in storage, try to get a fresh one
      if (!token) {
        console.log("No FCM token in storage, trying to get fresh token...");
        try {
          token = await messaging().getToken();
          if (token) {
            await AsyncStorage.setItem("fcm_token", token);
            console.log("Fresh FCM token obtained and stored");
          }
        } catch (fcmError) {
          console.log("Error getting fresh FCM token:", fcmError);
        }
      }
      
      setFcmToken(token);
    } catch (error) {
      console.log("Error getting FCM token from storage:", error);
    }
  };

  const copyFCMToken = async () => {
    if (fcmToken) {
      Clipboard.setString(fcmToken);
      Alert.alert(t('settings.copied'), t('settings.fcmCopied'));
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadUserAndDeviceData();
      getFCMToken(); // Refresh FCM token when screen is focused
    }, [])
  );

  const loadUserAndDeviceData = async () => {
    try {
      const jsonValue = await Storage.getItem("loginUserData");
      if (jsonValue === null) {
        return;
      }

      let userData;
      try {
        userData =
          typeof jsonValue === "string" ? JSON.parse(jsonValue) : jsonValue;
      } catch (parseError) {
        console.error("JSON parse error:", parseError);
        return;
      }

      if (!userData?.uid) {
        console.warn("No uid found in userData:", userData);
        return;
      }

      setUserProfile({
        name: userData.name || t('settings.unknown'),
        email: userData.email || t('settings.noEmail'),
      });

      const response = await getUser(userData.uid);

      if (response?.devices?.length > 0) {
        const deviceImei = response.devices[0].device_id || response.devices[0];
        const deviceData = await DeviceAPI.getWatchDetails(deviceImei);
        setDeviceDetails(deviceData || { imei: deviceImei });
      }
    } catch (error) {
      console.error("Error loading data:", error);
    }
  };

  const handleSettingToggle = async (setting) => {
    if (setting === "notifications") {
      if (!settings.notifications) {
        try {
          if (Device.isDevice) {
            const { status: existingStatus } =
              await Notifications.getPermissionsAsync();
            let finalStatus = existingStatus;

            if (existingStatus !== "granted") {
              const { status } = await Notifications.requestPermissionsAsync();
              finalStatus = status;
            }

            if (finalStatus === "granted") {
              await toggleSetting("notifications");
            } else {
              Alert.alert(
                t('settings.permissionRequired'),
                t('settings.notificationPermissionMessage'),
                [{ text: t('common.ok') }]
              );
              return;
            }
          } else {
            Alert.alert(
              t('settings.physicalDeviceRequired'),
              t('settings.physicalDeviceMessage'),
              [{ text: t('common.ok') }]
            );
            return;
          }
        } catch (error) {
          console.error("Error getting push token:", error);
          Alert.alert(t('common.error'), t('settings.failedToEnableNotifications'), [
            { text: t('common.ok') },
          ]);
          return;
        }
      } else {
        await toggleSetting("notifications");
      }
    } else if (setting === "locationTracking") {
      if (!settings.locationTracking) {
        try {
          const { status } = await Location.requestForegroundPermissionsAsync();
          if (status === "granted") {
            await toggleSetting("locationTracking");
          } else {
            Alert.alert(
              t('settings.permissionRequired'),
              t('settings.locationPermissionMessage'),
              [{ text: t('common.ok') }]
            );
            return;
          }
        } catch (error) {
          console.error("Error requesting location permission:", error);
          Alert.alert(t('common.error'), t('settings.failedToEnableLocation'), [
            { text: t('common.ok') },
          ]);
          return;
        }
      } else {
        await toggleSetting("locationTracking");
      }
    } else {
      await toggleSetting(setting);
    }
  };

  const handleLanguageChange = async (languageCode) => {
    await changeLanguage(languageCode);
    Toast.show({
      type: 'success',
      text1: t('settings.languageChanged'),
      text2: currentLanguage === 'en' ? t('settings.languageChangedToAr') : t('settings.languageChangedToEn'),
      visibilityTime: 2000,
    });
  };

  const handleLogout = () => {
    Alert.alert(t('settings.confirmLogout'), t('settings.confirmLogoutMessage'), [
      { text: t('common.cancel'), style: "cancel" },
      {
        text: t('auth.logout'),
        style: "destructive",
        onPress: async () => {
          try {
            // Get persistent device fingerprint for logout API call
            // This ensures we use the same fingerprint that was used during login
            const fingerprint = await getPersistentDeviceFingerprint();
            
            try {
              // Call logout API to stop notifications
              await logout(fingerprint);
              console.log("Logout API called successfully with persistent fingerprint");
            } catch (apiError) {
              console.error("Error calling logout API:", apiError);
              // Continue with logout even if API call fails
            }

            // Clear authentication data immediately after logout API call
            // This prevents other API calls from using invalidated tokens
            await Storage.clearTokens();
            await AsyncStorage.multiRemove([
              "loginUserData",
              "deviceId",
              "defaultDevice",
              "selectedDevice",
              "fcm_token"
              // Note: We keep device_fingerprint and persistent device identifiers for consistency
              // FCM token is cleared to prevent cross-account notification leakage
            ]);
            
            // Show success toast
            Toast.show({
              type: 'success',
              text1: t('settings.logoutSuccess'),
              text2: t('settings.logoutSuccessMessage'),
              visibilityTime: 2000,
            });
            
            navigation.navigate("Login");
          } catch (error) {
            console.error("Error during logout:", error);
            Alert.alert(t('common.error'), t('settings.logoutError'));
          }
        },
      },
    ]);
  };

  const handleAccountDeletion = () => {
    Alert.alert(
      t('settings.confirmDeletion'),
      t('settings.confirmDeletionMessage'),
      [
        { text: t('common.cancel'), style: "cancel" },
        {
          text: t('common.delete'),
          style: "destructive",
          onPress: async () => {
            try {
              const accessToken = await Storage.getAccessToken();
              if (!accessToken) {
                Alert.alert(t('common.error'), t('settings.noAccessToken'));
                return;
              }

              await removeUser(accessToken);

              await Storage.clear();
              navigation.reset({
                index: 0,
                routes: [{ name: "Login" }],
              });

              Alert.alert(t('common.success'), t('settings.accountDeleted'));
            } catch (error) {
              console.error("Delete account error:", error);
              Alert.alert(
                t('common.error'),
                error.message || t('settings.deleteAccountError')
              );
            }
          },
        },
      ]
    );
  };

  const renderSettingItem = (
    icon,
    title,
    value,
    onPress,
    type = "toggle",
    iconColor
  ) => (
    <View
      style={[styles.settingItem, { backgroundColor: GlobalColors.surface }]}
    >
      <View style={styles.settingLeft}>
        <MaterialIcons
          name={icon}
          size={24}
          color={iconColor || GlobalColors.primary}
        />
        <Text style={[styles.settingText, { color: GlobalColors.darkGrey }]}>
          {title}
        </Text>
      </View>
      {type === "toggle" ? (
        <Switch
          value={value}
          onValueChange={onPress}
          trackColor={{ false: "#767577", true: GlobalColors.primary }}
          thumbColor="#ffffff"
        />
      ) : (
        <TouchableOpacity onPress={onPress} style={styles.settingRight}>
          <MaterialIcons
            name={isRTL ? "chevron-left" : "chevron-right"}
            size={24}
            color={GlobalColors.mediumGrey}
          />
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: GlobalColors.background }]}
    >
      <SharedHeader
        title={t('settings.title')}
        style={{ marginBottom: 20 }}
        showBackButton={true}
        onBackPress={() => navigation.goBack()}
      />

      {/* Profile Section */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: GlobalColors.mediumGrey }]}>
          {t('settings.profile')}
        </Text>
        <TouchableOpacity
          onPress={() => navigation.navigate("ProfileScreen")}
          activeOpacity={0.7}
        >
          <View
            style={[styles.card, { backgroundColor: GlobalColors.surface }]}
          >
            {userProfile && (
              <View style={styles.profileInfo}>
                <MaterialIcons
                  name="account-circle"
                  size={50}
                  color={GlobalColors.primary}
                />
                <View style={styles.profileText}>
                  <Text
                    style={[
                      styles.profileName,
                      { color: GlobalColors.darkGrey },
                    ]}
                  >
                    {userProfile.name}
                  </Text>
                  <Text
                    style={[
                      styles.profileEmail,
                      { color: GlobalColors.mediumGrey },
                    ]}
                  >
                    {userProfile.email}
                  </Text>
                </View>
                <MaterialIcons
                  name={isRTL ? "chevron-left" : "chevron-right"}
                  size={24}
                  color={GlobalColors.mediumGrey}
                  style={{ marginStart: "auto" }}
                />
              </View>
            )}
          </View>
        </TouchableOpacity>
      </View>

      {/* Connected Device Section */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: GlobalColors.mediumGrey }]}>
          {t('settings.connectedDevice')}
        </Text>
        {deviceDetails ? (
          <View
            style={[styles.card, { backgroundColor: GlobalColors.surface }]}
          >
            <View style={styles.deviceInfo}>
              <MaterialIcons
                name="watch"
                size={24}
                color={GlobalColors.primary}
              />
              <View style={styles.deviceText}>
                <Text
                  style={[styles.deviceName, { color: GlobalColors.darkGrey }]}
                >
                  {deviceDetails.watchName || t('settings.tapyWatch')}
                </Text>
                <Text
                  style={[styles.deviceId, { color: GlobalColors.mediumGrey }]}
                >
                  {t('device.imei')}: {deviceDetails.imei}
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            style={[
              styles.addDeviceButton,
              { backgroundColor: GlobalColors.surface },
            ]}
            onPress={() => navigation.navigate("AddedDeviceListScreen")}
          >
            <View style={styles.addDeviceContent}>
              <View style={styles.addDeviceIconContainer}>
                <MaterialIcons
                  name="add"
                  size={24}
                  color={GlobalColors.primary}
                />
              </View>
              <View style={styles.addDeviceTextContainer}>
                <Text
                  style={[
                    styles.addDeviceTitle,
                    { color: GlobalColors.darkGrey },
                  ]}
                >
                  {t('device.addDevice')}
                </Text>
                <Text
                  style={[
                    styles.addDeviceSubtitle,
                    { color: GlobalColors.mediumGrey },
                  ]}
                >
                  {t('device.connectDevice')}
                </Text>
              </View>
            </View>
            <MaterialIcons
              name={isRTL ? "chevron-left" : "chevron-right"}
              size={24}
              color={GlobalColors.mediumGrey}
            />
          </TouchableOpacity>
        )}
      </View>

      {/* Share Device Section */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: GlobalColors.mediumGrey }]}>
          {t('settings.shareDevice')}
        </Text>
        {deviceDetails ? (
          <View
            style={[styles.card, { backgroundColor: GlobalColors.surface }]}
          >
            <View style={styles.deviceInfo}>
              <MaterialIcons
                name="watch"
                size={24}
                color={GlobalColors.primary}
              />
              <View style={styles.deviceText}>
                <Text
                  style={[styles.deviceName, { color: GlobalColors.darkGrey }]}
                >
                  {deviceDetails.watchName || t('settings.tapyWatch')}
                </Text>
                <Text
                  style={[styles.deviceId, { color: GlobalColors.mediumGrey }]}
                >
                  IMEI: {deviceDetails.imei}
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            style={[
              styles.addDeviceButton,
              { backgroundColor: GlobalColors.surface },
            ]}
            onPress={() => navigation.navigate("ShareAddedDevice")}
          >
            <View style={styles.addDeviceContent}>
              <View style={styles.addDeviceIconContainer}>
                <MaterialIcons
                  name="add"
                  size={24}
                  color={GlobalColors.primary}
                />
              </View>
              <View style={styles.addDeviceTextContainer}>
                <Text
                  style={[
                    styles.addDeviceTitle,
                    { color: GlobalColors.darkGrey },
                  ]}
                >
                  {t('device.share')}
                </Text>
                <Text
                  style={[
                    styles.addDeviceSubtitle,
                    { color: GlobalColors.mediumGrey },
                  ]}
                >
                  {t('device.shareYourSmartWatch')}
                </Text>
              </View>
            </View>
            <MaterialIcons
              name={isRTL ? "chevron-left" : "chevron-right"}
              size={24}
              color={GlobalColors.mediumGrey}
            />
          </TouchableOpacity>
        )}
      </View>

      {/* App Settings Section */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: GlobalColors.mediumGrey }]}>
          {t('settings.appSettings')}
        </Text>
        {renderSettingItem(
          "notifications",
          t('settings.notifications'),
          settings.notifications,
          () => handleSettingToggle("notifications")
        )}
        {renderSettingItem(
          "location-on",
          t('settings.locationTracking'),
          settings.locationTracking,
          () => handleSettingToggle("locationTracking")
        )}
      </View>

      {/* Language Section */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: GlobalColors.mediumGrey }]}>
          {t('settings.language')}
        </Text>
        <TouchableOpacity
          style={[styles.settingItem, { backgroundColor: GlobalColors.surface }]}
          onPress={() => handleLanguageChange(currentLanguage === 'en' ? 'ar' : 'en')}
          activeOpacity={0.7}
        >
          <View style={styles.settingLeft}>
            <MaterialIcons
              name="language"
              size={24}
              color={GlobalColors.primary}
            />
            <Text style={[styles.settingText, { color: GlobalColors.darkGrey }]}>
              {t('settings.selectLanguage')}
            </Text>
          </View>
          <View style={styles.languageSelector}>
            <Text style={[styles.currentLanguageText, { color: GlobalColors.darkGrey }]}>
              {currentLanguage === 'en' ? t('settings.english') : t('settings.arabic')}
            </Text>
            <MaterialIcons
              name={isRTL ? "chevron-left" : "chevron-right"}
              size={24}
              color={GlobalColors.mediumGrey}
            />
          </View>
        </TouchableOpacity>
      </View>

      {/* Device Identifiers Section - DEBUG ONLY */}
      {/* <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: GlobalColors.mediumGrey }]}>
          Device Identifiers
        </Text>
        {deviceInfo && (
          <>
            <View style={[styles.infoContainer, { backgroundColor: GlobalColors.surface }]}>
              <Text style={[styles.infoLabel, { color: GlobalColors.darkGrey }]}>
                Device ID
              </Text>
              <Text style={[styles.infoValue, { color: GlobalColors.mediumGrey }]} numberOfLines={1}>
                {deviceInfo.deviceId}
              </Text>
            </View>
            <View style={[styles.infoContainer, { backgroundColor: GlobalColors.surface }]}>
              <Text style={[styles.infoLabel, { color: GlobalColors.darkGrey }]}>
                Device Fingerprint
              </Text>
              <Text style={[styles.infoValue, { color: GlobalColors.mediumGrey }]} numberOfLines={1}>
                {deviceInfo.fingerprint}
              </Text>
            </View>
            <View style={[styles.infoContainer, { backgroundColor: GlobalColors.surface }]}>
              <Text style={[styles.infoLabel, { color: GlobalColors.darkGrey }]}>
                Device Info
              </Text>
              <Text style={[styles.infoValue, { color: GlobalColors.mediumGrey }]} numberOfLines={2}>
                {deviceInfo.platform} • {deviceInfo.deviceName} • {deviceInfo.osVersion}
              </Text>
            </View>
          </>
        )}
      </View> */}

      {/* FCM Token Section - DEBUG ONLY */}
      {/* <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: GlobalColors.mediumGrey }]}>
          Push Notifications
        </Text>
        <TouchableOpacity
          style={[
            styles.fcmTokenContainer,
            { backgroundColor: GlobalColors.surface },
          ]}
          onPress={copyFCMToken}
          activeOpacity={0.7}
        >
          <View style={styles.fcmTokenContent}>
            <MaterialIcons
              name="notifications"
              size={24}
              color={GlobalColors.primary}
            />
            <View style={styles.fcmTokenTextContainer}>
              <Text
                style={[styles.fcmTokenLabel, { color: GlobalColors.darkGrey }]}
              >
                FCM Token
              </Text>
              <Text
                style={[
                  styles.fcmTokenValue,
                  { color: GlobalColors.mediumGrey },
                ]}
                numberOfLines={2}
              >
                {fcmToken || "Loading..."}
              </Text>
            </View>
            <MaterialIcons
              name="content-copy"
              size={20}
              color={GlobalColors.primary}
            />
          </View>
        </TouchableOpacity>
      </View> */}

      {/* Subscription Section */}
      {/* <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: GlobalColors.mediumGrey }]}>
          {t('settings.subscription') || 'Subscription'}
        </Text>
        {renderSettingItem(
          "card-giftcard",
          t('settings.subscription') || 'AI Services Subscription',
          null,
          () => navigation.navigate("SubscriptionScreen"),
          "button"
        )}
      </View> */}

      {/* Other Settings Section */}
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: GlobalColors.mediumGrey }]}>
          {t('settings.other')}
        </Text>
        {renderSettingItem("help", t('settings.helpSupport'), null, () => {}, "button")}
        {renderSettingItem(
          "privacy-tip",
          t('settings.privacyPolicy'),
          null,
          () => {},
          "button"
        )}
        {renderSettingItem("info", t('settings.about'), null, () => {}, "button")}
        {renderSettingItem(
          "delete",
          t('settings.deleteAccount'),
          null,
          handleAccountDeletion,
          "button",
          GlobalColors.error
        )}
      </View>

      {/* Action Buttons */}
      <View style={styles.actionButtons}>
        <TouchableOpacity
          style={[styles.actionButton, styles.logoutButton]}
          onPress={handleLogout}
        >
          <MaterialIcons name="logout" size={24} color="white" />
          <Text style={[styles.actionButtonText, styles.logoutButtonText]}>
            {t('auth.logout')}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Test / dev builds only: the new design system's component gallery. */}
      {__DEV__ || IS_TEST_BUILD ? (
        <TouchableOpacity
          onPress={() => navigation.navigate("DesignGallery")}
          accessibilityRole="button"
          style={{ alignSelf: "center", padding: 14, marginBottom: 24 }}
        >
          <Text style={{ fontFamily: "Tajawal-Medium", color: "#5D5D5F", textDecorationLine: "underline" }}>
            Design system (test build)
          </Text>
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  section: { marginBottom: 20, paddingHorizontal: 10 },
  sectionTitle: {
    marginBottom: 12,
    fontSize: 18,
    fontFamily: "Tajawal-Bold",
    paddingHorizontal: 20,
    textAlign: "left",
  },
  card: {
    borderRadius: 16,
    padding: 16,
    marginHorizontal: 16,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  profileInfo: { flexDirection: "row", alignItems: "center" },
  profileText: { marginStart: 16 },
  profileName: { fontSize: 18, fontFamily: "Tajawal-Bold" },
  profileEmail: { fontSize: 14, fontFamily: "Tajawal-Regular" },
  deviceInfo: { flexDirection: "row", alignItems: "center" },
  deviceText: { marginStart: 12 },
  deviceName: { fontSize: 16, fontFamily: "Tajawal-Bold" },
  deviceId: { fontSize: 14, fontFamily: "Tajawal-Regular" },
  settingItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    marginHorizontal: 16,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  settingLeft: { 
    flexDirection: "row", 
    alignItems: "center", 
    flex: 1,
  },
  settingRight: {
    padding: 4,
  },
  settingText: { 
    marginStart: 12, 
    fontSize: 16, 
    fontFamily: "Tajawal-Medium", 
    textAlign: "left",
  },
  actionButtons: { padding: 20, gap: 12, marginBottom: 30 },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    borderRadius: 12,
    gap: 8,
  },
  actionButtonText: { fontSize: 16, fontFamily: "Tajawal-Bold" },
  logoutButton: { backgroundColor: GlobalColors.error },
  logoutButtonText: { color: "white" },
  infoContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    elevation: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  infoLabel: {
    fontSize: 14,
    fontFamily: "Tajawal-Medium",
    flex: 1,
  },
  infoValue: {
    fontSize: 12,
    fontFamily: "Tajawal-Regular",
    flex: 2,
    textAlign: "right",
  },
  addDeviceButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    borderRadius: 16,
    elevation: 2,
    marginHorizontal: 16,
  },
  addDeviceContent: { 
    flexDirection: "row", 
    alignItems: "center", 
    flex: 1,
  },
  fcmTokenContainer: {
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    marginHorizontal: 16,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  fcmTokenContent: {
    flexDirection: "row",
    alignItems: "center",
  },
  fcmTokenTextContainer: {
    flex: 1,
    marginStart: 12,
  },
  fcmTokenLabel: {
    fontSize: 16,
    fontFamily: "Tajawal-Medium",
    marginBottom: 4,
  },
  fcmTokenValue: {
    fontSize: 13,
    fontFamily: "Tajawal-Regular",
    marginTop: 4,
  },
  languageSelector: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  currentLanguageText: {
    fontSize: 15,
    fontFamily: "Tajawal-Medium",
  },
  addDeviceIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(0, 122, 255, 0.1)",
    justifyContent: "center",
    alignItems: "center",
    marginEnd: 16,
  },
  addDeviceTextContainer: { flex: 1 },
  addDeviceTitle: { fontSize: 16, fontFamily: "Tajawal-Bold", marginBottom: 4, textAlign: "left" },
  addDeviceSubtitle: { fontSize: 14, fontFamily: "Tajawal-Regular", textAlign: "left" },
});
