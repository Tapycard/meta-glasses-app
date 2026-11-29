import { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from "react-native";
import { GlobalColors } from "../styles/global";
import { useNavigation } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SharedHeader } from "../components/SharedHeader";
import { createDevice } from "../services/api";
import { useLanguage } from "../context/LanguageContext";

export const DeviceConnectionScreen = () => {
  // Force manual entry mode
  const [imeiNumber, setImeiNumber] = useState("");
  const [deviceName, setDeviceName] = useState("");
  const [error, setError] = useState(null);
  const [deviceNameError,setDeviceNameError] = useState(null);
  const [loading, setLoading] = useState(false);
  const { t, isRTL } = useLanguage();

  const navigation = useNavigation();

  const handleManualImeiSubmit = async () => {
    setLoading(true);
    try {
      setError(null);
      setDeviceNameError(null);
      if (imeiNumber.length !== 15 || isNaN(imeiNumber)) {
        setLoading(false);
        setError(t('deviceConnection.invalidImei'));
      }
      if (!deviceName.trim()) {
        // Ensure deviceName is not empty
        setDeviceNameError(t('deviceConnection.missingDeviceName'));
        setLoading(false);
      }
      if (!deviceName.trim() || imeiNumber.length !== 15 || isNaN(imeiNumber)) {
        return;
      }
      const jsonValue = await AsyncStorage.getItem("loginUserData");
      if (jsonValue === null) {
        throw new Error(t('deviceConnection.missingDeviceInfo'));
      }
      const userData = JSON.parse(jsonValue);      
      await createDevice({device_name:deviceName,device_id:imeiNumber,root_user:userData.uid});      
      setLoading(false);
      navigation.navigate("AddedDeviceListScreen")
      return
    } catch (error) {
      setLoading(false)
      setError(error.message); // Handle any other unexpected errors
    }
  };

  return (
    <View
      style={[styles.container, { backgroundColor: GlobalColors.background }]}
    >
      <SharedHeader
        title={t('deviceConnection.connectDeviceTitle')}
        showBackButton
        onBackPress={() => navigation.goBack()}
      />

      <View style={styles.manualEntryContainer}>
        <Text style={[styles.header, { textAlign: isRTL ? "left" : "left" }]}>{t('deviceConnection.connectDeviceTitle')}</Text>
        <Text
          style={[
            styles.label,
            { color: GlobalColors.darkGrey, textAlign: isRTL ? "left" : "left" },
          ]}
        >
          {t('deviceConnection.enterDeviceName')}
        </Text>
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: "white",
              color: GlobalColors.darkGrey,
              borderColor: GlobalColors.mediumGrey,
              textAlign: isRTL ? "right" : "left",
            },
          ]}
          value={deviceName}
          onChangeText={setDeviceName}
          placeholder={t('deviceConnection.deviceName')}
          placeholderTextColor={GlobalColors.mediumGrey}
        />
        {deviceNameError && (
          <Text style={[styles.errorText, { textAlign: isRTL ? "left" : "left" }]}>{deviceNameError}</Text>
        )}
        <Text
          style={[
            styles.label,
            { color: GlobalColors.darkGrey, textAlign: isRTL ? "left" : "left" },
          ]}
        >
          {t('deviceConnection.enterIMEI')}
        </Text>
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: "white",
              color: GlobalColors.darkGrey,
              borderColor: GlobalColors.mediumGrey,
              textAlign: isRTL ? "right" : "left",
            },
          ]}
          value={imeiNumber}
          onChangeText={setImeiNumber}
          placeholder={t('deviceConnection.imeiPlaceholder')}
          placeholderTextColor={GlobalColors.mediumGrey}
          keyboardType="numeric"
          maxLength={15}
        />
        {error && <Text style={[styles.errorText, { textAlign: isRTL ? "left" : "left" }]}>{error}</Text>}
        <TouchableOpacity
          style={styles.submitButton}
          onPress={handleManualImeiSubmit}
        >
          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color="#fff" />
              <Text style={styles.loadingText}>{t('deviceConnection.pleaseWait')}</Text>
            </View>
          ) : (
            <Text style={styles.submitButtonText}>{t('deviceConnection.connectDevice')}</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  manualEntryContainer: {
    padding: 20,
  },
  label: {
    fontSize: 16,
    fontFamily: "Tajawal-Medium",
    marginBottom: 8,
  },
  header: {
    fontSize: 24,
    fontWeight: "bold",
    textAlign: "start",
    marginBottom: 20,
  },
  input: {
    borderWidth: 1,
    borderColor: GlobalColors.mediumGrey,
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    fontFamily: "Tajawal-Regular",
    marginBottom: 5,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  loadingText: {
    color: "#fff",
    marginStart: 8,
    fontSize: 16,
  },
  submitButton: {
    backgroundColor: GlobalColors.primary,
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 25,
  },
  loadingContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  submitButtonText: {
    color: "white",
    fontSize: 16,
    fontFamily: "Tajawal-Bold",
  },
  errorText: {
    color: GlobalColors.error,
    fontFamily: "Tajawal-Regular",
    fontSize: 14,
    textAlign: "start",
    marginBottom: 5,
  },
});