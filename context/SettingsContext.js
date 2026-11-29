import { createContext, useState, useContext, useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { Alert, Linking } from "react-native";

export const SettingsContext = createContext();

export const SettingsProvider = ({ children }) => {
  const [settings, setSettings] = useState({
    notifications: true,
    locationTracking: true,
    darkMode: false,
    healthMonitoring: true,
    language: 'en',
  });

  // Load settings from storage on app start
  useEffect(() => {
    loadSettings();
  }, []);


  const loadSettings = async () => {
    try {
      const savedSettings = await AsyncStorage.getItem("appSettings");
      if (savedSettings) {
        setSettings(JSON.parse(savedSettings));
      }
    } catch (error) {
      console.error("Error loading settings:", error);
    }
  };

  const saveSettings = async (newSettings) => {
    try {
      await AsyncStorage.setItem("appSettings", JSON.stringify(newSettings));
      setSettings(newSettings);
    } catch (error) {
      console.error("Error saving settings:", error);
    }
  };

  const toggleSetting = async (setting) => {
    const newSettings = { ...settings };

    switch (setting) {
      case "locationTracking":
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted" && !settings.locationTracking) {
          Alert.alert(
            "Permission Required",
            "Please enable location services in your device settings to use this feature."
          );
          return;
        }
        newSettings.locationTracking = !settings.locationTracking;
        break;

      case "notifications":
        // Simple toggle for notifications
        newSettings.notifications = !settings.notifications;
        break;

      case "darkMode":
        newSettings.darkMode = !settings.darkMode;
        break;

      case "healthMonitoring":
        newSettings.healthMonitoring = !settings.healthMonitoring;
        break;

      default:
        break;
    }

    await saveSettings(newSettings);
  };

  const handleCustomLink = async (setting) => {
    try {
      let url;
      switch (setting) {
        case "privacyPolicy":
          url = "https://google.com";
          break;
        case "termsOfService":
          url = "https://google.com";
          break;
        case "aboutUs":
          url = "https://google.com";
          break;
        default:
          return;
      }

      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        await Linking.openURL(url);
      } else {
        Alert.alert("Error", "Cannot open this URL");
      }
    } catch (error) {
      console.error("Error opening URL:", error);
      Alert.alert("Error", "Failed to open link");
    }
  };

  const changeLanguage = async (languageCode) => {
    const newSettings = { ...settings, language: languageCode };
    await saveSettings(newSettings);
  };

  return (
    <SettingsContext.Provider
      value={{ settings, toggleSetting, handleCustomLink, changeLanguage }}
    >
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettings = () => useContext(SettingsContext);
