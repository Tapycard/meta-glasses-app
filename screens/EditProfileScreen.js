import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { GlobalColors } from "../styles/global";
import { getUser, updateUser } from "../services/api";
import { SharedHeader } from "../components/SharedHeader";
import { useNavigation } from "@react-navigation/native";
import { useForm, Controller } from "react-hook-form";
import CustomInput from "../components/CustomInput";
import CustomButton from "../components/CustomButton";
import Storage from "../utils/storage";
import { useLanguage } from "../context/LanguageContext";

export const EditProfileScreen = () => {
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const navigation = useNavigation();
  const { t, isRTL } = useLanguage();
  const [loading, setLoading] = useState(true);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    defaultValues: {
      username: "",
      email: "",
      name: "",
      password: "",
    },
  });

  useEffect(() => {
    fetchProfileData();
  }, []);

  const fetchProfileData = async () => {
    try {
      const rawUserData = await Storage.getItem("loginUserData");
      if (!rawUserData) throw new Error(t('profile.missingUserInfo'));

      let userData;
      if (typeof rawUserData === "string") {
        try {
          userData = JSON.parse(rawUserData);
        } catch {
          throw new Error(t('profile.invalidUserData'));
        }
      } else {
        userData = rawUserData;
      }

      if (!userData.uid) throw new Error(t('profile.userIdNotFound'));

      const response = await getUser(userData.uid);
      const userProfile =
        Array.isArray(response.data) && response.data.length > 0
          ? response.data[0]
          : response.data;

      if (!userProfile) throw new Error(t('profile.noValidData'));

      reset({
        username: userProfile.username || "",
        email: userProfile.email || "",
        name: userProfile.name || "",
        password: "",
      });
    } catch (error) {
      Alert.alert(t('common.error'), t('profile.loadProfileError'));
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = async (data) => {
    try {
      setLoading(true);
      const rawUserData = await Storage.getItem("loginUserData");
      if (!rawUserData) throw new Error(t('profile.missingUserInfo'));

      let userData;
      if (typeof rawUserData === "string") {
        try {
          userData = JSON.parse(rawUserData);
        } catch {
          throw new Error(t('profile.invalidUserData'));
        }
      } else {
        userData = rawUserData;
      }

      if (!userData.uid) throw new Error(t('profile.userIdNotFound'));

      const payload = {
        name: data.name,
        email: data.email,
        username: data.username,
        ...(data.password && { password: data.password }),
      };

      const response = await updateUser(userData.uid, payload);

      const updatedProfile = {
        ...userData,
        name: data.name,
        email: data.email,
        username: data.username,
      };
      await Storage.setItem("loginUserData", JSON.stringify(updatedProfile));
      await Storage.setItem("userProfileData", JSON.stringify(updatedProfile));

      Alert.alert(t('common.success'), t('profile.updateProfileSuccess'));
      navigation.goBack();
    } catch (error) {
      Alert.alert(
        t('common.error'),
        error.response?.data?.message || t('profile.updateProfileError')
      );
    } finally {
      setLoading(false);
    }
  };

  const renderInfoItem = (icon, label, value) => (
    <View style={[styles.infoItem, { backgroundColor: GlobalColors.surface }]}>
      <View style={styles.infoLabel}>
        <MaterialIcons name={icon} size={24} color={GlobalColors.primary} />
        <Text style={[styles.label, { color: GlobalColors.text }]}>{label}</Text>
      </View>
      <Text style={[styles.value, { color: GlobalColors.text }]}>{value || "-"}</Text>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: GlobalColors.background }]}>
      <SharedHeader
        title={t('profile.editProfileInfo')}
        showBackButton
        onBackPress={() => navigation.goBack()}
      />
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={GlobalColors.primary} />
        </View>
      ) : (
        <ScrollView
          style={[styles.scrollView, { backgroundColor: GlobalColors.background }]}
          contentContainerStyle={styles.content}
        >
          <View style={styles.content}>
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: GlobalColors.text, alignSelf: isRTL ? 'flex-start' : 'flex-start' }]}>
                {t('profile.personalInformation')}
              </Text>
            </View>
            <View style={styles.formContainer}>
              <Controller
                name="username"
                control={control}
                rules={{ required: t('profile.usernameRequired') }}
                render={({ field: { onChange, value } }) => (
                  <CustomInput
                    placeholder={t('profile.username')}
                    onChangeText={onChange}
                    value={value}
                    error={errors.username}
                    errorText={errors?.username?.message}
                    style={{ textAlign: isRTL ? 'right' : 'left' }}
                  />
                )}
              />
              <Controller
                name="email"
                control={control}
                rules={{
                  required: t('profile.emailRequired'),
                  pattern: {
                    value: EMAIL_REGEX,
                    message: t('profile.validEmail'),
                  },
                }}
                render={({ field: { onChange, value } }) => (
                  <CustomInput
                    placeholder={t('profile.email')}
                    onChangeText={onChange}
                    value={value}
                    error={errors.email}
                    errorText={errors?.email?.message}
                    keyboardType="email-address"
                    style={{ textAlign: isRTL ? 'right' : 'left' }}
                  />
                )}
              />
              <Controller
                name="name"
                control={control}
                rules={{ required: t('profile.nameRequired') }}
                render={({ field: { onChange, value } }) => (
                  <CustomInput
                    placeholder={t('auth.name')}
                    onChangeText={onChange}
                    value={value}
                    error={errors.name}
                    errorText={errors?.name?.message}
                    style={{ textAlign: isRTL ? 'right' : 'left' }}
                  />
                )}
              />
              <Controller
                name="password"
                control={control}
                rules={{
                  minLength: {
                    value: 6,
                    message: t('profile.passwordLength'),
                  },
                }}
                render={({ field: { onChange, value } }) => (
                  <CustomInput
                    placeholder={t('profile.newPasswordOptional')}
                    onChangeText={onChange}
                    value={value}
                    error={errors.password}
                    errorText={errors?.password?.message}
                    secureTextEntry={true}
                    style={{ textAlign: isRTL ? 'right' : 'left' }}
                  />
                )}
              />
              <CustomButton
                title={t('profile.updateProfile')}
                pressHandler={handleSubmit(onSubmit)}
                style={styles.signupButton}
                disabled={loading}
              />
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
  signupButton: { marginTop: 35, width: "100%" },
  scrollView: { flex: 1 },
  content: { padding: 16 },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 18, fontFamily: "Tajawal-Bold", marginBottom: 12 },
  infoItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
  },
  infoLabel: { flexDirection: "row", alignItems: "center" },
  label: { marginStart: 12, fontSize: 16, fontFamily: "Tajawal-Medium" },
  value: { fontSize: 16, fontFamily: "Tajawal-Regular" },
});
