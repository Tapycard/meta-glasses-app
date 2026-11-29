import { useForm, Controller } from "react-hook-form";
import { useNavigation } from "@react-navigation/native";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
} from "react-native";
import { useEffect, useState } from "react";
import AuthLayout from "../components/AuthLayout";
import AuthField from "../components/AuthField";
import AuthButton from "../components/AuthButton";
import Storage from "../utils/storage";
import { login, setPushToken } from "../services/api";
import messaging from "@react-native-firebase/messaging";
import { GlobalColors } from "../styles/global";
import { UI } from "../styles/ui";
import Toast from "react-native-toast-message";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getPersistentDeviceFingerprint } from "../utils/deviceIdentifier";
import { MaterialIcons } from "@expo/vector-icons";
import { useLanguage } from "../context/LanguageContext";

export default function LoginScreen() {
  const navigation = useNavigation();
  const [rememberMe, setRememberMe] = useState(false);
  const { t } = useLanguage();
  
  const {
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      username: "",
      password: "",
    },
  });

  // Load saved credentials on component mount
  useEffect(() => {
    const loadSavedCredentials = async () => {
      try {
        // Add a small delay to ensure the component is fully mounted
        await new Promise(resolve => setTimeout(resolve, 100));
        
        const savedUsername = await AsyncStorage.getItem("saved_username");
        const rememberMeStatus = await AsyncStorage.getItem("remember_me");
        // Older versions stored the password in plain text - remove it
        await AsyncStorage.removeItem("saved_password");
        
        if (savedUsername && rememberMeStatus === "true") {
          // Only the username is remembered; the password is never stored
          reset({
            username: savedUsername,
            password: "",
          });
          setRememberMe(true);
        }
      } catch (error) {
        console.log("Error loading saved credentials:", error);
      }
    };
    
    loadSavedCredentials();
  }, [reset]);

  const navigateToSignup = () => {
    reset();
    navigation.navigate("Signup");
  };

  const handleRememberMeToggle = async (isChecked) => {
    setRememberMe(isChecked);
    
    if (isChecked) {
      // Save current form values when remember me is checked
      const currentUsername = watch("username");
      
      if (currentUsername) {
        await AsyncStorage.setItem("saved_username", currentUsername);
        await AsyncStorage.setItem("remember_me", "true");
      }
    } else {
      // Clear saved credentials when remember me is unchecked
      await AsyncStorage.removeItem("saved_username");
      await AsyncStorage.removeItem("saved_password");
      await AsyncStorage.removeItem("remember_me");
    }
  };

  const handleLogin = async ({ username, password }) => {
  try {
    const response = await login(username, password);
    const { access_token, refresh_token, devices } = response;

    if (!access_token || !refresh_token) {
      throw new Error("Tokens are missing in the response");
    }

    if (Array.isArray(devices) && devices.length > 0) {
      const storedDeviceId = await Storage.getDeviceId();
      const storedDeviceUid = await Storage.getDefaultDevice();
      let defaultDeviceId = storedDeviceId;
      let defaultDeviceUid = storedDeviceUid;

      if (storedDeviceId) {
        const foundDevice = devices.find(
          (item) => item.device_id === storedDeviceId
        );
        defaultDeviceId = foundDevice
          ? foundDevice.device_id
          : devices[0].device_id;
        defaultDeviceUid = foundDevice ? foundDevice.uid : devices[0].uid;
      } else {
        defaultDeviceId = devices[0].device_id;
        defaultDeviceUid = devices[0].uid;
      }

      await Storage.setDeviceId(defaultDeviceId);
      await Storage.setDefaultDevice(defaultDeviceUid);
    } else {
      console.warn("No devices found, proceeding without device selection");
    }

    // Register FCM token with backend after successful login
    try {
      let fcmToken = await AsyncStorage.getItem("fcm_token");
      
      // If no token in storage, try to get a fresh one
      if (!fcmToken) {
        console.log("No FCM token in storage, trying to get fresh token...");
        try {
          fcmToken = await messaging().getToken();
          if (fcmToken) {
            await AsyncStorage.setItem("fcm_token", fcmToken);
            console.log("Fresh FCM token obtained and stored");
          }
        } catch (fcmError) {
          console.log("Error getting fresh FCM token:", fcmError);
        }
      } else {
        console.log("Using existing FCM token from storage");
      }
      
      if (fcmToken) {
        console.log("Registering FCM token with backend after login...");
        // Use persistent device fingerprint that remains consistent across app reinstalls
        const deviceFingerprint = await getPersistentDeviceFingerprint();
        await setPushToken(fcmToken, deviceFingerprint);
        console.log("FCM token registered with backend successfully");
        // Store fingerprint for logout API call (this will be the same persistent fingerprint)
        await AsyncStorage.setItem("device_fingerprint", deviceFingerprint);
      } else {
        console.log("No FCM token available to register with backend");
      }
    } catch (error) {
      console.log("Error registering FCM token with backend:", error);
    }

    if (rememberMe) {
      await AsyncStorage.setItem("saved_username", username);
      await AsyncStorage.setItem("remember_me", "true");
    }

    Toast.show({
      type: "success",
      text1: t('auth.loginSuccessful'),
      text2: t('auth.welcomeBack', { name: username }),
      position: "top",
      visibilityTime: 3000,
    });

    navigation.reset({
      index: 0,
      routes: [{ name: "TabNavigator" }],
    });
  } catch (error) {
    console.error("Login error:", error);

    let errorMessage = t('auth.unexpectedError');

    if (typeof error === "string" && error === "Bad username or password") {
      errorMessage = t('auth.incorrectCredentials');
    } else if (
      error?.response?.status === 401 &&
      error?.response?.data?.msg === "Bad username or password"
    ) {
      errorMessage = t('auth.incorrectCredentials');
    }

    Toast.show({
      type: "error",
      text1: t('auth.loginError'),
      text2: errorMessage,
      position: "top",
      visibilityTime: 4000,
    });
  }
};

  return (
    <AuthLayout
      title={t('auth.signInHeading')}
      subtitle={t('auth.signInSubheading')}
      footer={
        <View style={styles.footer}>
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.promptText}>{t('auth.dontHaveAccount')}</Text>
            <View style={styles.dividerLine} />
          </View>
          <AuthButton
            title={t('auth.createAccountHeading')}
            onPress={navigateToSignup}
            variant="secondary"
          />
        </View>
      }
    >
      <Controller
        name="username"
        control={control}
        rules={{
          required: t('auth.emailRequired'),
        }}
        render={({ field: { onChange, value } }) => (
          <AuthField
            label={t('auth.email')}
            icon="person-outline"
            placeholder={t('auth.email')}
            onChangeText={onChange}
            value={value}
            errorText={errors?.username?.message}
            autoComplete="username"
            ltr
            returnKeyType="next"
          />
        )}
      />

      <Controller
        name="password"
        control={control}
        rules={{
          required: t('auth.passwordRequired'),
        }}
        render={({ field: { onChange, value } }) => (
          <AuthField
            label={t('auth.password')}
            icon="lock-closed-outline"
            placeholder="••••••••"
            onChangeText={onChange}
            value={value}
            errorText={errors?.password?.message}
            secureTextEntry
            autoComplete="password"
            ltr
            returnKeyType="done"
            onSubmitEditing={handleSubmit(handleLogin)}
          />
        )}
      />

      <Pressable
        style={styles.checkboxContainer}
        onPress={() => handleRememberMeToggle(!rememberMe)}
        hitSlop={6}
      >
        <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
          {rememberMe && <MaterialIcons name="check" size={14} color={UI.bg} />}
        </View>
        <Text style={styles.rememberMeText}>{t('auth.rememberMe')}</Text>
      </Pressable>

      <AuthButton
        title={t('auth.login')}
        onPress={handleSubmit(handleLogin)}
        loading={isSubmitting}
      />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  checkboxContainer: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    marginTop: 2,
    marginBottom: 22,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderWidth: 1.5,
    borderColor: UI.faint,
    borderRadius: 6,
    marginEnd: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  checkboxChecked: {
    backgroundColor: UI.ink,
    borderColor: UI.ink,
  },
  rememberMeText: {
    fontFamily: "Tajawal-Medium",
    color: UI.inkSoft,
    fontSize: 14,
    marginTop: 2,
  },
  footer: {
    marginTop: 8,
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: UI.line,
  },
  promptText: {
    marginHorizontal: 12,
    fontFamily: "Tajawal-Regular",
    fontSize: 13,
    color: UI.muted,
  },
});
