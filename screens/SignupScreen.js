import { useForm, Controller } from "react-hook-form";
import { useNavigation } from "@react-navigation/native";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
} from "react-native";
//hooks & components
import AuthLayout from "../components/AuthLayout";
import AuthField from "../components/AuthField";
import AuthButton from "../components/AuthButton";
//styles
import { GlobalColors } from "../styles/global";
import { UI } from "../styles/ui";
import { Ionicons } from "@expo/vector-icons";
import { createUser } from "../services/api";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import Toast from "react-native-toast-message";
import { useLanguage } from "../context/LanguageContext";

// Validation patterns
const PasswordPattern = "^(?=.*[A-Za-z])(?=.*\\d)(?=.*[@$!%*#?&])[A-Za-z\\d@$!%*#?&]{8,16}$";
const EmailPattern = "[A-Za-z0-9\\._%+\\-]+@[A-Za-z0-9\\.\\-]+\\.[A-Za-z]{2,}";
const IMEIPattern = "^\\d{10,20}$";

export default SignupScreen = () => {
  const navigation = useNavigation();
  const { t, isRTL } = useLanguage();

  // Removed duplicate authentication check - handled in App.js
  // This prevents the login screen flash issue

  const {
    control,
    handleSubmit,
    reset,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      email: "",
      name: "",
      username: "",
      password: "",
      device_name: "",
      device_id: "",
    },
  });
  const [responseData, setResponseData] = useState(null);
  const [step, setStep] = useState(1);

  const goToDeviceStep = async () => {
    const valid = await trigger(["name", "email", "username", "password"]);
    if (valid) setStep(2);
  };
  const navigateHandler = () => {
    reset();
    navigation.navigate("Login");
  };
 const handlesignUp = async ({
  email,
  name,
  password,
  username,
  device_id,
  device_name,
}) => {
  try {
    const requestData = {
      name: String(name),
      email: String(email),
      username: String(username),
      password: String(password),
      device: {
        device_name: String(device_name),
        device_id: String(device_id),
      },
    };
    
    const data = await createUser(requestData);
    
    Toast.show({
      type: "success",
      text1: t('auth.signupSuccessful'),
      text2: t('auth.signupSuccess'),
      position: "top",
      visibilityTime: 3000,
    });
    navigation.navigate("Login");
    setResponseData(data);
    
  } catch (error) {
    console.error("Signup error:", error);
    
    // Handle different error types
    if (error.message && error.message.includes("E11000")) {
      Toast.show({
        type: "error",
        text1: t('auth.signupError'),
        text2: t('auth.emailAlreadyTaken'),
        position: "top",
        visibilityTime: 4000,
      });
    } else if (error.message) {
      let errorMessage = error.message;
      
      // Try to parse JSON error message
      try {
        if (errorMessage.startsWith('{') && errorMessage.endsWith('}')) {
          const parsedError = JSON.parse(errorMessage);
          if (parsedError.message) {
            errorMessage = parsedError.message;
          }
        }
      } catch (e) {
        // Failed to parse, use original message
      }

      if (errorMessage === "This username or email is already taken.") {
        errorMessage = t('auth.usernameOrEmailTaken');
      }

      Toast.show({
        type: "error",
        text1: t('auth.signupError'),
        text2: errorMessage,
        position: "top",
        visibilityTime: 4000,
      });
    } else {
      Toast.show({
        type: "error",
        text1: t('auth.signupError'),
        text2: t('auth.unexpectedError'),
        position: "top",
        visibilityTime: 4000,
      });
    }
  }
};
  // const onSubmit = async ({ email, displayName, password }) => {
  //   try {
  //     const response = await AuthAPI.signup(displayName, email, password);
  //     console.log(response);

  //     // Store the token and user data
  //     await AsyncStorage.setItem("userToken", response.token);
  //     await AsyncStorage.setItem(
  //       "userData",
  //       JSON.stringify({
  //         id: response._id,
  //         fullName: response.fullName,
  //         email: response.email,
  //         role: response.role,
  //       })
  //     );

  //     navigation.navigate("DeviceConnection");
  //   } catch (error) {
  //     Alert.alert("Error", error.message);
  //     console.error("Signup error:", error);
  //     setError(error.message);
  //   }
  // };

  return (
    <AuthLayout
      showHero={false}
      title={step === 1 ? t('auth.createAccountHeading') : t('auth.deviceStepHeading')}
      subtitle={step === 1 ? t('auth.createAccountSubheading') : t('auth.deviceStepSubheading')}
      topSlot={
        <View style={styles.stepper}>
          <View style={styles.stepTop}>
            {step === 2 ? (
              <Pressable onPress={() => setStep(1)} hitSlop={10} style={styles.backButton}>
                <Ionicons name={isRTL ? "arrow-forward" : "arrow-back"} size={18} color={UI.ink} />
              </Pressable>
            ) : null}
            <Text style={styles.stepCount}>
              {t('auth.stepOf', { current: step, total: 2 })}
            </Text>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: step === 1 ? "50%" : "100%" }]} />
          </View>
        </View>
      }
      footer={
        <View style={styles.footer}>
          <Text style={styles.promptText}>{t('auth.alreadyHaveAccount')}</Text>
          <Pressable onPress={navigateHandler} hitSlop={8}>
            <Text style={styles.linkText}>{t('auth.login')}</Text>
          </Pressable>
        </View>
      }
    >
      <View style={step === 1 ? null : styles.hidden}>
      <Controller
        name="name"
        control={control}
        rules={{
          required: t('auth.nameRequired'),
        }}
        render={({ field: { onChange, value } }) => (
          <AuthField
            label={t('auth.name')}
            icon="person-outline"
            placeholder={t('auth.name')}
            onChangeText={onChange}
            value={value}
            errorText={errors?.name?.message}
            autoCapitalize="words"
          />
        )}
      />
      <Controller
        name="email"
        control={control}
        rules={{
          required: t('auth.emailRequired'),
          pattern: {
            value: new RegExp(EmailPattern),
            message: t('auth.invalidEmail'),
          },
        }}
        render={({ field: { onChange, value } }) => (
          <AuthField
            label={t('auth.emailPlaceholder')}
            icon="mail-outline"
            placeholder="name@example.com"
            ltr
            onChangeText={onChange}
            value={value}
            errorText={errors?.email?.message}
            keyboardType="email-address"
            autoComplete="email"
          />
        )}
      />
      <Controller
        name="username"
        control={control}
        rules={{
          required: t('auth.usernameRequired'),
        }}
        render={({ field: { onChange, value } }) => (
          <AuthField
            label={t('auth.usernamePlaceholder')}
            icon="at-outline"
            placeholder={t('auth.usernamePlaceholder')}
            onChangeText={onChange}
            value={value}
            errorText={errors?.username?.message}
            autoComplete="username"
            ltr
          />
        )}
      />
      <Controller
        name="password"
        control={control}
        rules={{
          required: t('auth.passwordRequired'),
          pattern: {
            value: new RegExp(PasswordPattern),
            message: t('auth.passwordPattern'),
          },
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
            autoComplete="new-password"
            ltr
          />
        )}
      />

        <AuthButton title={t('auth.continue')} onPress={goToDeviceStep} style={styles.cta} />
      </View>

      <View style={step === 2 ? null : styles.hidden}>
        <View style={styles.deviceHint}>
          <Ionicons name="information-circle-outline" size={18} color={UI.muted} />
          <Text style={styles.deviceHintText}>{t('auth.imeiHint')}</Text>
        </View>
      <Controller
        name="device_id"
        control={control}
        rules={{
          required: t('auth.imeiRequired'),
          pattern: {
            value: new RegExp(IMEIPattern),
            message: t('auth.imeiPattern'),
          },
        }}
        render={({ field: { onChange, value } }) => (
          <AuthField
            label={t('auth.imeiPlaceholder')}
            icon="barcode-outline"
            placeholder="123456789012345"
            ltr
            onChangeText={onChange}
            value={value}
            errorText={errors?.device_id?.message}
            keyboardType="numeric"
            maxLength={20}
          />
        )}
      />
      <Controller
        name="device_name"
        control={control}
        rules={{
          required: t('auth.deviceNameRequired'),
        }}
        render={({ field: { onChange, value } }) => (
          <AuthField
            label={t('auth.deviceNamePlaceholder')}
            icon="watch-outline"
            placeholder={t('auth.deviceNamePlaceholder')}
            onChangeText={onChange}
            value={value}
            errorText={errors?.device_name?.message}
            autoCapitalize="sentences"
          />
        )}
      />

        <AuthButton
          title={t('auth.signup')}
          onPress={handleSubmit(handlesignUp, (errs) => {
            if (errs.name || errs.email || errs.username || errs.password) setStep(1);
          })}
          loading={isSubmitting}
          style={styles.cta}
        />
      </View>
    </AuthLayout>
  );
};

const styles = StyleSheet.create({
  hidden: {
    display: "none",
  },
  stepper: {
    marginTop: 16,
    marginBottom: 20,
  },
  stepTop: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  backButton: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: UI.fill,
    alignItems: "center",
    justifyContent: "center",
    marginEnd: 10,
  },
  stepCount: {
    fontFamily: "Tajawal-Bold",
    fontSize: 13,
    color: UI.muted,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: UI.fill,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 2,
    backgroundColor: UI.ink,
  },
  deviceHint: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 12,
    borderRadius: 14,
    backgroundColor: UI.canvas,
    marginBottom: 16,
  },
  deviceHintText: {
    flex: 1,
    marginStart: 8,
    fontFamily: "Tajawal-Regular",
    fontSize: 13,
    lineHeight: 19,
    color: UI.muted,
    textAlign: "left",
  },
  cta: {
    marginTop: 8,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 8,
  },
  promptText: {
    fontFamily: "Tajawal-Regular",
    fontSize: 15,
    color: UI.muted,
    marginEnd: 6,
  },
  linkText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 15,
    color: UI.ink,
    textDecorationLine: "underline",
  },
});
