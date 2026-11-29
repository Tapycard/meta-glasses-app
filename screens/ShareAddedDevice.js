import { useState, useEffect } from "react";
import {
  StyleSheet,
  View,
  SafeAreaView,
  TouchableOpacity,
  TextInput,
  Alert,
  Animated,
  Modal,
  Pressable,
  Platform,
} from "react-native";
import { Text } from "react-native-paper";
import { GlobalColors } from "../styles/global";
import { SharedHeader } from "../components/SharedHeader";
import CustomButton from "../components/CustomButton";
import { MaterialIcons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import {
  deleteSharedDevice,
  getUser,
  updateSharedDevice,
  createSharedDevice,
  getSharedDevice,
} from "../services/api";
import Storage from "../utils/storage";
import { useLanguage } from "../context/LanguageContext";

export const ShareAddedDevice = () => {
  const navigation = useNavigation();
  const { t, isRTL } = useLanguage();
  const [modalVisible, setModalVisible] = useState(false);
  const [devices, setDevices] = useState([]);
  const [updateDeviceId, setUpdateDeviceId] = useState("");
  const [modalMode, setModalMode] = useState("update");
  const slideAnim = new Animated.Value(300);
  const [formData, setFormData] = useState({
    email: "",
    device_id: "",
  });

  useEffect(() => {
    fetchDevices();
  }, []);

  const fetchDevices = async () => {
    try {
      // Call the shared devices API (no parameters needed)
      const sharedDevicesResponse = await getSharedDevice();

      // Extract devices from the response structure shown in Swagger
      let deviceData = [];

      if (sharedDevicesResponse.data && sharedDevicesResponse.data.devices) {
        deviceData = sharedDevicesResponse.data.devices;
      }

      // You might also want to handle shared_devices if needed
      const sharedDevices = sharedDevicesResponse.data?.shared_devices || [];

      if (!Array.isArray(deviceData)) {
        console.warn("Device data is not an array:", deviceData);
        setDevices([]);
      } else {
        setDevices(deviceData);
      }
    } catch (err) {
      console.error("Error fetching shared devices:", err.message);
      Alert.alert(t('common.error'), t('shareDevice.loadError'));
      setDevices([]);
    }
  };

  const handleSubmit = async () => {
    try {
      if (!formData.email.trim()) {
        Alert.alert(t('shareDevice.invalidEmail'), t('shareDevice.invalidEmailMessage'));
        return;
      }
      if (
        formData.device_id.length !== 15 ||
        isNaN(Number(formData.device_id))
      ) {
        Alert.alert(
          t('shareDevice.invalidIMEI'),
          t('shareDevice.invalidIMEIMessage')
        );
        return;
      }

      const payload = {
        email: formData.email,
        device_id: formData.device_id,
      };

      if (modalMode === "update") {
        const response = await updateSharedDevice(updateDeviceId, payload);

        if (!response?.data) {
          throw new Error(t('shareDevice.updateError'));
        }

        const updatedDevice = {
          ...devices.find(
            (device) => String(device.uid) === String(updateDeviceId)
          ),
          ...payload,
          uid: updateDeviceId,
          device_name: response.data.device_name || payload.device_id,
          device_id: response.data.device_id || payload.device_id,
        };

        const updatedDevices = devices.map((device) =>
          String(device.uid) === String(updateDeviceId) ? updatedDevice : device
        );
        setDevices(updatedDevices);

        const rawUserData = await Storage.getItem("loginUserData");
        let userData =
          typeof rawUserData === "string"
            ? JSON.parse(rawUserData)
            : rawUserData;
        const updatedUserData = {
          ...userData,
          devices: updatedDevices,
        };
        await Storage.setItem("loginUserData", JSON.stringify(updatedUserData));

        Alert.alert(t('common.success'), t('shareDevice.updateSuccess'));
      } else if (modalMode === "share") {
        const response = await createSharedDevice(payload);

        if (!response?.data) {
          throw new Error(t('shareDevice.createError'));
        }

        Alert.alert(
          t('common.success'),
          `${t('shareDevice.shareSuccess')}${formData.email}.`
        );
      }

      resetForm();
      closeModal();
    } catch (error) {
      console.error(
        `Error ${modalMode === "update" ? "updating" : "sharing"} device:`,
        error.message
      );
      Alert.alert(
        t('common.error'),
        error.message || t('shareDevice.genericError')
      );
    }
  };

  const resetForm = () => {
    setFormData({
      email: "",
      device_id: "",
    });
    setModalMode("update");
  };

  const openModal = (mode = "update", device = null) => {
    setModalMode(mode);
    if (device) {
      setUpdateDeviceId(device.uid);
      setFormData({
        email: "",
        device_id: device.device_id,
      });
    }
    setModalVisible(true);
    Animated.timing(slideAnim, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }).start();
  };

  const closeModal = () => {
    resetForm();
    setUpdateDeviceId("");
    Animated.timing(slideAnim, {
      toValue: 300,
      duration: 300,
      useNativeDriver: true,
    }).start(() => {
      // Defer state update to avoid useInsertionEffect warning
      setTimeout(() => setModalVisible(false), 0);
    });
  };

  return (
    <View
      style={[styles.container, { backgroundColor: GlobalColors.background }]}
    >
      <SharedHeader
        title={t('shareDevice.title')}
        showBackButton
        onBackPress={() => navigation.goBack()}
        onRightPress={() => navigation.navigate("DeviceConnection")}
      />
      <SafeAreaView style={styles.container}>
        <View style={styles.section}>
          <Text style={styles.header}>{t('shareDevice.title')}</Text>
          {devices.length === 0 ? (
            <Text style={styles.emptyText}>{t('deviceList.noDevices')}</Text>
          ) : (
            devices.map((item, index) => (
              <View
                key={index}
                style={[
                  styles.settingItem,
                  {
                    backgroundColor: "white",
                  },
                ]}
              >
                <MaterialIcons
                  name="devices"
                  size={24}
                  color={GlobalColors.primary}
                />
                <Text
                  style={[
                    styles.settingText,
                    {
                      color: GlobalColors.darkGrey,
                      marginStart: 12,
                      flex: 1,
                    },
                  ]}
                >
                  {item.device_name}
                </Text>
                <View style={styles.settingRight}>
                  <TouchableOpacity
                    style={styles.shareButton}
                    onPress={() => openModal("share", item)}
                  >
                    <MaterialIcons
                      name="share"
                      size={24}
                      color={GlobalColors.primary}
                    />
                    <Text style={styles.shareButtonText}>{t('common.share')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.viewButton}
                    onPress={() =>
                      navigation.navigate("SharedDeviceDetails", {
                        device: item, // Pass the entire device object
                      })
                    }
                  >
                    <MaterialIcons
                      name="visibility"
                      size={24}
                      color={GlobalColors.secondary}
                    />
                    <Text style={styles.viewButtonText}>{t('common.view')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </View>

        {modalVisible && (
          <Modal
            animationType="none"
            transparent={true}
            visible={modalVisible}
            onRequestClose={closeModal}
          >
            <View style={styles.modalOverlay}>
              <TouchableOpacity
                style={styles.modalBackground}
                activeOpacity={1}
                onPress={closeModal}
              />
              <Animated.View
                style={[
                  styles.modalContainer,
                  { transform: [{ translateY: slideAnim }] },
                ]}
              >
                <View style={styles.modalHandle} />
                <Text style={styles.modalTitle}>
                  {modalMode === "update" ? t('shareDevice.title') : t('shareDevice.title')}
                </Text>
                <View style={styles.inputGroup}>
                  <Text style={[styles.settingText]}>{t('shareDevice.shareWith')}</Text>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: GlobalColors.background,
                        color: GlobalColors.darkGrey,
                        textAlign: isRTL ? 'right' : 'left',
                      },
                    ]}
                    value={formData.email}
                    onChangeText={(text) =>
                      setFormData({ ...formData, email: text })
                    }
                    placeholder={t('shareDevice.emailOrPhone')}
                    placeholderTextColor={GlobalColors.mediumGrey}
                    keyboardType="email-address"
                  />
                </View>
                <View style={styles.inputGroup}>
                  <Text style={[styles.settingText]}>{t('deviceConnection.imeiNumber')}</Text>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: GlobalColors.background,
                        color: GlobalColors.darkGrey,
                        textAlign: isRTL ? 'right' : 'left',
                      },
                    ]}
                    value={formData.device_id}
                    onChangeText={(text) =>
                      setFormData({ ...formData, device_id: text })
                    }
                    placeholder={t('shareDevice.enterIMEI')}
                    placeholderTextColor={GlobalColors.mediumGrey}
                    keyboardType="numeric"
                    maxLength={15}
                  />
                </View>
                <View style={styles.buttonContainer}>
                  <CustomButton
                    pressHandler={handleSubmit}
                    title={
                      modalMode === "update" ? t('shareDevice.title') : t('shareDevice.shareButton')
                    }
                    style={styles.loginButton}
                  />
                  {modalMode === "update" && (
                    <View style={styles.signupPrompt}>
                      <Pressable
                        onPress={() => handleRemovePress(updateDeviceId)}
                      >
                        <Text style={styles.linkText}>{t('deviceList.removeDevice')}</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              </Animated.View>
            </View>
          </Modal>
        )}
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    fontSize: 24,
    fontWeight: "bold",
    textAlign: "left",
    marginBottom: 10,
    marginStart: 20,
    marginTop: 10,
    lineHeight: Platform.OS === 'ios' ? 36 : 32,
    includeFontPadding: false,
  },
  section: {
    marginBottom: 20,
    paddingHorizontal: 10,
  },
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
    minHeight: 60,
  },
  settingLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  settingRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  settingText: {
    fontSize: 16,
    fontFamily: "Tajawal-Medium",
    lineHeight: Platform.OS === 'ios' ? 24 : 20,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  emptyText: {
    fontSize: 16,
    fontFamily: "Tajawal-Regular",
    color: GlobalColors.mediumGrey,
    textAlign: "center",
    marginTop: 20,
    lineHeight: Platform.OS === 'ios' ? 24 : 20,
    includeFontPadding: false,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalBackground: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  modalContainer: {
    backgroundColor: "white",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingTop: 10,
    height: "85%",
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: -3,
    },
    shadowOpacity: 0.1,
    shadowRadius: 5,
    elevation: 10,
  },
  modalHandle: {
    width: 40,
    height: 5,
    backgroundColor: "#e0e0e0",
    borderRadius: 3,
    alignSelf: "center",
    marginBottom: 10,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "bold",
    marginBottom: 20,
    textAlign: "center",
  },
  inputGroup: {
    marginBottom: 8,
  },
  input: {
    padding: 16,
    borderRadius: 12,
    fontFamily: "Tajawal-Regular",
    fontSize: 16,
    backgroundColor: "rgba(0, 0, 0, 0.05)",
    borderWidth: 0.3,
  },
  buttonContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  loginButton: {
    marginTop: 24,
    width: "100%",
  },
  signupPrompt: {
    flexDirection: "row",
    marginTop: 15,
    alignItems: "center",
    width: "100%",
    justifyContent: "center",
    opacity: 0.7,
  },
  linkText: {
    fontFamily: "Tajawal-Bold",
    color: GlobalColors.error,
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
  shareButton: {
    flexDirection: "row",
    alignItems: "center",
    padding: 8,
    borderRadius: 8,
    backgroundColor: GlobalColors.primary + "15",
  },
  shareButtonText: {
    marginStart: 4,
    fontSize: 14,
    fontFamily: "Tajawal-Medium",
    color: GlobalColors.primary,
    lineHeight: Platform.OS === 'ios' ? 20 : 18,
    includeFontPadding: false,
  },
  viewButton: {
    flexDirection: "row",
    alignItems: "center",
    padding: 8,
    borderRadius: 8,
    backgroundColor: GlobalColors.secondary + "15",
  },
  viewButtonText: {
    marginStart: 4,
    fontSize: 14,
    fontFamily: "Tajawal-Medium",
    color: GlobalColors.secondary,
    lineHeight: Platform.OS === 'ios' ? 20 : 18,
    includeFontPadding: false,
  },
});
