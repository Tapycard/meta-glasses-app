import { useFonts } from "expo-font";
import { NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import { useCallback, useState, useEffect } from "react";
import { SettingsProvider } from "./context/SettingsContext";
import { ThemeProvider, useTheme } from "./context/ThemeContext";
import { LanguageProvider } from "./context/LanguageContext";
import { View, Platform, I18nManager } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { TabNavigator } from "./navigators/TabNavigator";
import { DeviceConnectionScreen } from "./screens/DeviceConnectionScreen";
import { WatchEditorScreen } from "./screens/WatchEditorScreen";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Storage from "./utils/storage";

// Release builds must not write tokens, locations or health data to the device log
if (!__DEV__) {
  console.log = () => {};
  console.info = () => {};
  console.debug = () => {};
}
import LoginScreen from "./screens/LoginScreen";
import SignupScreen from "./screens/SignupScreen";
import GeofenceEditorScreen from "./screens/GeofenceEditorScreen";
import { DataProvider } from "./context/DataContext";
import { TestBuildBanner } from "./components/TestBuildBanner";
import { AlarmScreen } from "./screens/AlarmScreen";
import { LocationHistoryScreen } from "./screens/LocationHistoryScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import { EditProfileScreen } from "./screens/EditProfileScreen";
import { AddedDeviceListScreen } from "./screens/AddedDeviceListScreen";
import { Provider as PaperProvider, MD3LightTheme } from "react-native-paper";
import { GlobalColors } from "./styles/global";
import { SettingsScreen } from "./screens/SettingsScreen";
import VideoCallScreen from "./screens/VideoCallScreen";
import { ShareAddedDevice, ShareAddedScreen } from "./screens/ShareAddedDevice";
import { SharedDeviceDetails } from "./screens/SharedDeviceDetails";
import * as Notifications from "expo-notifications";
import CustomSplashScreen from "./screens/SplashScreen";
import Toast from "react-native-toast-message";
import { AppDialogHost, toastConfig } from "./components/AppDialog";
import { HealthTab } from "./screens/tabs/HealthTab";
import VitalDetailScreen from "./screens/VitalDetailScreen";
import { SubscriptionScreen } from "./screens/SubscriptionScreen";
import ChatbotScreen from "./screens/ChatbotScreen";
import { AIServicesScreen } from "./screens/AIServicesScreen";
import { GlassesScreen } from "./screens/GlassesScreen";
import { DesignGallery } from "./src/design/DesignGallery";
import { handlePushForGlasses } from "./src/glasses/glassesAlerts";
import { GlassesCallScreen } from "./src/awareness/call/GlassesCallScreen";
import { IncomingCallScreen } from "./src/awareness/call/IncomingCallScreen";
import { IncomingCallWatcher } from "./src/awareness/call/IncomingCallWatcher";
import { GlassesLinkKeeper } from "./src/glasses/linkManager";
import { WearerSettingsSync } from "./src/awareness/wearerSettingsSync";

// Lets the glasses-call watcher open the incoming-call screen from outside the navigator.
const navigationRef = createNavigationContainerRef();
import { StripeProvider } from "@stripe/stripe-react-native";
import messaging from "@react-native-firebase/messaging";

// Configure background message handler
messaging().setBackgroundMessageHandler(async remoteMessage => {
  console.log('Message handled in the background!', remoteMessage);
  // Speaks SOS/fall/removed on Meta glasses when Glasses Mode is on and they are worn.
  await handlePushForGlasses();
});

// Configure notification handler for foreground notifications
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const Stack = createNativeStackNavigator();

const AppContent = () => {
  const theme = useTheme();
  const [isAppReady, setIsAppReady] = useState(false);
  const [initialRoute, setInitialRoute] = useState(null);

  useEffect(() => {
    const getTokenAndPermission = async () => {
      try {
        const authStatus = await messaging().requestPermission();
        const enabled =
          authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
          authStatus === messaging.AuthorizationStatus.PROVISIONAL;

        if (enabled) {
          console.log("FCM permission granted");

          const fcmToken = await messaging().getToken();
          if (fcmToken) {
            console.log("FCM Token");
            // Store FCM token for later registration after login
            await AsyncStorage.setItem("fcm_token", fcmToken);
          } else {
            console.log("Failed to get FCM token");
          }
        } else {
          console.log("FCM permission not granted");
        }
      } catch (error) {
        console.log("Error getting FCM token:", error);
      }
    };

    getTokenAndPermission();

    // Listen for token refresh
    const unsubscribeTokenRefresh = messaging().onTokenRefresh(async (token) => {
      console.log("FCM Token refreshed");
      try {
        await AsyncStorage.setItem("fcm_token", token);
        console.log("Updated FCM token in storage");
      } catch (error) {
        console.log("Error updating FCM token in storage:", error);
      }
    });

    return unsubscribeTokenRefresh;
  }, []);

  // Handle foreground notifications
  useEffect(() => {
    const unsubscribe = messaging().onMessage(async remoteMessage => {
      console.log('FCM message received in foreground:', JSON.stringify(remoteMessage));
      
      // On iOS, Firebase automatically displays the notification via the notification handler
      // Only schedule a local notification on Android where FCM doesn't auto-display
      if (Platform.OS === 'android') {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: remoteMessage.notification?.title || 'New Notification',
            body: remoteMessage.notification?.body || 'You have a new message',
            data: remoteMessage.data || {},
          },
          trigger: null,
        });
      }
      await handlePushForGlasses();
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    const initializeApp = async () => {
      try {
        // Check for authentication token
        const token = await Storage.getAccessToken();
        
        if (token) {
          // User is authenticated, go directly to main app
          setInitialRoute("TabNavigator");
        } else {
          // No token, show login screen
          setInitialRoute("Login");
        }
      } catch (error) {
        console.log("Error checking auth:", error);
        // On error, default to login screen
        setInitialRoute("Login");
      }
    };

    initializeApp();
  }, []);

  const paperTheme = {
    ...MD3LightTheme,
    colors: {
      ...MD3LightTheme.colors,
      primary: GlobalColors.primary,
      background: theme.colors.background,
      surface: theme.colors.surface,
      text: theme.colors.text,
    },
  };

  if (!isAppReady || !initialRoute) {
    return <CustomSplashScreen onFinish={() => setIsAppReady(true)} />;
  }

  return (
    <StripeProvider
      publishableKey="pk_test_51PVAQnDgp2HK2gYZFmjU4gJqSssFnypbCWKnDtOdHXeZcQkt9p1tw0alKTOAjy3GmCghouKAQdD8MBhm2bl5afIy00068uWUXN"
      merchantIdentifier="merchant.com.tapy.app" // Your merchant identifier from app.json
    >
      <PaperProvider theme={paperTheme}>
        <DataProvider>
          <SettingsProvider>
            <View style={{ flex: 1 }}>
              <StatusBar style={theme.dark ? "light" : "dark"} />
              <NavigationContainer ref={navigationRef}>
              <Stack.Navigator
                initialRouteName={initialRoute}
                screenOptions={{ headerShown: false }}
              >
                <Stack.Screen name="Login" component={LoginScreen} />
                <Stack.Screen name="Signup" component={SignupScreen} />
                <Stack.Screen
                  name="DeviceConnection"
                  component={DeviceConnectionScreen}
                  options={{ gestureEnabled: false }}
                />
                <Stack.Screen
                  name="TabNavigator"
                  component={TabNavigator}
                  options={{ gestureEnabled: false }}
                />
                <Stack.Screen
                  name="WatchEditorScreen"
                  component={WatchEditorScreen}
                />
                <Stack.Screen name="HealthTab" component={HealthTab} />
                <Stack.Screen name="VitalDetail" component={VitalDetailScreen} />
                <Stack.Screen
                  name="ShareAddedDevice"
                  component={ShareAddedDevice}
                />
                <Stack.Screen
                  name="SharedDeviceDetails"
                  component={SharedDeviceDetails}
                />
                <Stack.Screen
                  name="AddGeofence"
                  component={GeofenceEditorScreen}
                />
                <Stack.Screen name="AlarmScreen" component={AlarmScreen} />
                <Stack.Screen
                  name="LocationHistoryScreen"
                  component={LocationHistoryScreen}
                />
                <Stack.Screen
                  name="SettingsScreen"
                  component={SettingsScreen}
                />
                <Stack.Screen
                  name="EditGeofenceScreen"
                  component={GeofenceEditorScreen}
                  options={{ gestureEnabled: false }}
                />
                <Stack.Screen
                  name="EditProfileScreen"
                  component={EditProfileScreen}
                />
                <Stack.Screen
                  name="AddedDeviceListScreen"
                  component={AddedDeviceListScreen}
                  options={{ gestureEnabled: false }}
                />
                <Stack.Screen name="ProfileScreen" component={ProfileScreen} />
                <Stack.Screen
                  name="SubscriptionScreen"
                  component={SubscriptionScreen}
                />
                <Stack.Screen
                  name="AIServicesScreen"
                  component={AIServicesScreen}
                />
                <Stack.Screen
                  name="ChatbotScreen"
                  component={ChatbotScreen}
                />
                <Stack.Screen name="GlassesScreen" component={GlassesScreen} />
                <Stack.Screen name="DesignGallery" component={DesignGallery} options={{ headerShown: false }} />
                <Stack.Screen name="GlassesCallScreen" component={GlassesCallScreen} options={{ gestureEnabled: false }} />
                <Stack.Screen name="IncomingCallScreen" component={IncomingCallScreen} options={{ gestureEnabled: false }} />
              </Stack.Navigator>
            </NavigationContainer>
            <Toast config={toastConfig} />
            <AppDialogHost />
            <TestBuildBanner />
            <IncomingCallWatcher navigationRef={navigationRef} />
            <GlassesLinkKeeper />
            <WearerSettingsSync />
          </View>
        </SettingsProvider>
      </DataProvider>
    </PaperProvider>
    </StripeProvider>
  );
};

export default function App() {
  const [fontsLoaded] = useFonts({
    "Tajawal-Regular": require("./assets/fonts/Tajawal-Regular.ttf"),
    "Tajawal-Medium": require("./assets/fonts/Tajawal-Medium.ttf"),
    "Tajawal-Bold": require("./assets/fonts/Tajawal-Bold.ttf"),
  });

  // Initialize RTL based on saved language preference
  useEffect(() => {
    const initializeRTL = async () => {
      try {
        const savedLanguage = await AsyncStorage.getItem('app_language');
        const isArabic = savedLanguage === 'ar';
        
        // Only update if there's a mismatch
        if (isArabic !== I18nManager.isRTL) {
          I18nManager.allowRTL(isArabic);
          I18nManager.forceRTL(isArabic);
        }
      } catch (error) {
        console.log('Error initializing RTL:', error);
      }
    };
    
    initializeRTL();
  }, []);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <ThemeProvider>
      <LanguageProvider>
        <View style={{ flex: 1 }}>
          <AppContent />
        </View>
      </LanguageProvider>
    </ThemeProvider>
  );
}
