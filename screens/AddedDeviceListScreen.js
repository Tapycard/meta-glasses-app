import { useState, useEffect } from "react";
import {
  StyleSheet,
  View,
  SafeAreaView,
  TouchableOpacity,
  TextInput,
  Switch,
  Alert,
  Animated,
  Modal,
  Pressable,
} from "react-native";
import { Text } from "react-native-paper";
import { GlobalColors } from "../styles/global";
import { SharedHeader } from "../components/SharedHeader";
import CustomButton from "../components/CustomButton";
import { MaterialIcons } from "@expo/vector-icons";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import {
  deleteDevice,
  getUser,
  updateDevice,
  getSharedDevice,
} from "../services/api";
import Storage from "../utils/storage";
import { useLanguage } from "../context/LanguageContext";

export const AddedDeviceListScreen = () => {
  const isFocused = useIsFocused();
  const navigation = useNavigation();
  const { t, isRTL } = useLanguage();
  const [value, setValue] = useState(false);
  const [defaultDeviceId, setDefaultDeviceId] = useState("");
  const [modalVisible, setModalVisible] = useState(false);
  const [devices, setDevices] = useState([]);
  const [sharedDevices, setSharedDevices] = useState([]);
  const [updateDeviceId, setUpdateDeviceId] = useState("");
  const [showSharedDevices, setShowSharedDevices] = useState(false);
  const slideAnim = new Animated.Value(300);
  const [formData, setFormData] = useState({
    device_name: "",
    device_id: "",
  });

  useEffect(() => {
    if (isFocused) {
      fetchDevices();
      fetchSharedDevices();
    }
  }, [isFocused]);

  const fetchDevices = async () => {
    try {
      const rawUserData = await Storage.getItem("loginUserData");
      if (rawUserData === null) {
        throw new Error(t('deviceList.missingUserInfo'));
      }

      let userData;
      if (typeof rawUserData === "string") {
        try {
          userData = JSON.parse(rawUserData);
        } catch (parseError) {
          throw new Error(t('deviceList.invalidUserData'));
        }
      } else {
        userData = rawUserData;
      }
      if (!userData.uid) {
        throw new Error(t('deviceList.userIdNotFound'));
      }

      const userResponse = await getUser(userData.uid);

      let deviceData = [];

      // Try different possible response structures
      if (Array.isArray(userResponse.data) && userResponse.data.length > 0) {
        if (userResponse.data[0].devices) {
          deviceData = userResponse.data[0].devices;
        } else if (userResponse.data[0].device_id) {
          deviceData = userResponse.data;
        }
      } else if (
        userResponse.data &&
        Array.isArray(userResponse.data.devices)
      ) {
        deviceData = userResponse.data.devices;
      } else if (Array.isArray(userResponse.data)) {
        deviceData = userResponse.data;
      }

      if (!Array.isArray(deviceData)) {
        console.warn("Device data is not an array:", deviceData);
        setDevices([]);
      } else {
        setDevices(deviceData);
      }

      const defaultDevice = await Storage.getDefaultDevice();

      // FIX: Always ensure we have a valid default device
      if (
        defaultDevice &&
        deviceData.find((d) => String(d.uid) === String(defaultDevice))
      ) {
        setDefaultDeviceId(defaultDevice);
      } else if (deviceData.length > 0) {
        const newDefaultId = deviceData[0].uid;
        await Storage.setDefaultDevice(newDefaultId);
        await Storage.setItem("selectedDevice", JSON.stringify(deviceData[0]));
        setDefaultDeviceId(newDefaultId);
      } else {
        setDefaultDeviceId(""); // No devices available
      }
    } catch (err) {
      console.error("Error in fetchDevices:", err.message);
      Alert.alert(t('common.error'), t('deviceList.loadDevicesError'));
      setDevices([]);
      setDefaultDeviceId("");
    }
  };

  const fetchSharedDevices = async () => {
    try {
      const response = await getSharedDevice();

      // Debug: Log the full response
      console.log(
        "Shared Devices API Response:",
        JSON.stringify(response, null, 2)
      );

      let sharedDeviceData = [];

      // Based on your API response structure: { data: { devices: [], shared_devices: [] } }
      if (response.data && Array.isArray(response.data.shared_devices)) {
        sharedDeviceData = response.data.shared_devices;
      }
      // Alternative structure: response.data is the array directly
      else if (Array.isArray(response.data)) {
        sharedDeviceData = response.data;
      }

      console.log("Extracted shared devices:", sharedDeviceData);
      setSharedDevices(sharedDeviceData);
    } catch (error) {
      console.error("Error fetching shared devices:", error.message);
      Alert.alert(t('common.error'), t('deviceList.loadSharedDevicesError'));
      setSharedDevices([]);
    }
  };

  const handleSubmit = async () => {
    try {
      if (
        formData.device_id.length !== 15 ||
        isNaN(Number(formData.device_id))
      ) {
        Alert.alert(
          t('deviceConnection.invalidImei'),
          t('deviceConnection.invalidImei')
        );
        return;
      }
      if (!formData.device_name.trim()) {
        Alert.alert(t('deviceList.invalidDeviceName'), t('deviceList.invalidDeviceNameMessage'));
        return;
      }

      const rawUserData = await Storage.getItem("loginUserData");
      if (!rawUserData) {
        throw new Error(t('deviceList.missingUserInfo'));
      }

      let userData;
      if (typeof rawUserData === "string") {
        try {
          userData = JSON.parse(rawUserData);
        } catch (parseError) {
          console.error(
            "JSON parse error for update:",
            parseError,
            "Raw value:",
            rawUserData
          );
          throw new Error(t('deviceList.invalidUserData'));
        }
      } else {
        userData = rawUserData;
      }

      if (!userData.uid) {
        throw new Error(t('deviceList.userIdNotFound'));
      }

      const updatePayload = {
        device_name: formData.device_name,
        device_id: formData.device_id,
        root_user: userData.uid,
      };
      const response = await updateDevice(updateDeviceId, updatePayload);

      if (!response?.data) {
        throw new Error(t('deviceList.updateDeviceError'));
      }

      // Refresh the device list from API to get latest data
      await fetchDevices();

      // Update storage with the latest data
      const updatedUserData = {
        ...userData,
        devices: devices, // This will now contain the refreshed data
      };
      await Storage.setItem("loginUserData", JSON.stringify(updatedUserData));

      if (String(defaultDeviceId) === String(updateDeviceId)) {
        const updatedDevice = devices.find(
          (device) => String(device.uid) === String(updateDeviceId)
        );
        if (updatedDevice) {
          await Storage.setItem(
            "selectedDevice",
            JSON.stringify(updatedDevice)
          );
          await Storage.setDeviceId(updatedDevice.device_id);
        }
      }

      resetForm();
      closeModal();
      Alert.alert(t('common.success'), t('deviceList.updateSuccess'));
    } catch (error) {
      console.error("Error submitting device:", error.message);
      Alert.alert(
        "Error",
        error.message || t('common.genericError')
      );
    }
  };

  const handleRemovePress = async (device) => {
    Alert.alert(
      t('deviceList.removeDevice'),
      t('deviceList.confirmRemoveMessage'),
      [
        {
          text: t('common.cancel'),
          style: "cancel",
        },
        {
          text: t('deviceList.remove'),
          style: "destructive",
          onPress: async () => {
            try {
              // Pass the device_id (IMEI) to the API in URL params
              await deleteDevice(device.device_id);

              // Refresh from server to ensure we have the latest data
              await fetchDevices();

              Alert.alert(t('common.success'), t('deviceList.deleteSuccess'));
            } catch (error) {
              console.error(
                "handleRemovePress - error deleting device:",
                error.message
              );
              Alert.alert(t('common.error'), error.message || t('deviceList.deleteError'));
            }
          },
        },
      ]
    );
  };

  const resetForm = () => {
    setFormData({
      device_name: "",
      device_id: "",
    });
  };

  const openModal = () => {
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

  const toggleSharedDevices = () => {
    setShowSharedDevices(!showSharedDevices);
  };

  return (
    <View
      style={[styles.container, { backgroundColor: GlobalColors.background }]}
    >
      <SharedHeader
        title={t('deviceList.title')}
        showBackButton
        rightIcon="add"
        onBackPress={() => navigation.goBack()}
        onRightPress={() => navigation.navigate("DeviceConnection")}
      />
      <SafeAreaView style={styles.container}>
        {/* Device List Section */}
        <View style={styles.section}>
          <Text style={styles.header}>{t('deviceList.title')}</Text>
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
                <TouchableOpacity
                  style={styles.settingLeft}
                  onPress={() => {
                    setUpdateDeviceId(item.uid);
                    setFormData({
                      device_name: item.device_name,
                      device_id: item.device_id,
                    });
                    openModal();
                  }}
                >
                  <MaterialIcons
                    name="devices"
                    size={24}
                    color={GlobalColors.primary}
                  />
                  <View
                    style={{
                      flexDirection: "column",
                      alignItems: "flex-start",
                    }}
                  >
                    <Text
                      style={[
                        styles.settingText,
                        {
                          color: GlobalColors.darkGrey,
                        },
                      ]}
                    >
                      {item.device_name}
                    </Text>
                    <Text
                      style={{ marginStart: 10, fontSize: 12, color: "#888", textAlign: "left" }}
                    >
                      IMEI: {item.device_id}
                    </Text>
                  </View>
                </TouchableOpacity>
                <View style={styles.settingRight}>
                 
                  <TouchableOpacity
                    style={styles.removeButton}
                    onPress={() => handleRemovePress(item)}
                  >
                    <MaterialIcons
                      name="delete-outline"
                      size={24}
                      color={GlobalColors.error}
                    />
                    <Text style={styles.removeButtonText}>{t('deviceList.remove')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Toggle Button for Shared Devices */}
        <TouchableOpacity
          style={styles.toggleButton}
          onPress={toggleSharedDevices}
        >
          <Text style={styles.toggleButtonText}>
            {showSharedDevices ? t('deviceList.hideSharedDevices') : t('deviceList.showSharedDevices')}
          </Text>
        </TouchableOpacity>

        {/* Shared Device Section */}
        {showSharedDevices && (
          <View style={styles.section}>
            <Text style={styles.header}>{t('deviceList.sharedDevices')}</Text>
            {sharedDevices.length === 0 ? (
              <Text style={styles.emptyText}>{t('deviceList.noSharedDevices')}</Text>
            ) : (
              sharedDevices.map((item, index) => (
                <View
                  key={index}
                  style={[
                    styles.settingItem,
                    {
                      backgroundColor: "white",
                    },
                  ]}
                >
                  <View style={styles.settingLeft}>
                    <MaterialIcons
                      name="devices-other"
                      size={24}
                      color={GlobalColors.secondary}
                    />
                    <View
                      style={{
                        flexDirection: "column",
                        alignItems: "flex-start",
                      }}
                    >
                      <Text
                        style={[
                          styles.settingText,
                          {
                            color: GlobalColors.darkGrey,
                          },
                        ]}
                      >
                        {item.device_name || t('deviceList.unnamedDevice')}
                      </Text>
                      <Text
                        style={{ marginStart: 10, fontSize: 12, color: "#888", textAlign: "left" }}
                      >
                        IMEI: {item.device_id}
                      </Text>
                    </View>
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        {/* Update Device Modal */}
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
                <Text style={styles.modalTitle}>{t('deviceList.deviceInfo')}</Text>
                <View style={styles.inputGroup}>
                  <Text style={[styles.settingText]}>{t('deviceConnection.deviceName')}</Text>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: GlobalColors.background,
                        color: GlobalColors.darkGrey,
                        textAlign: isRTL ? "right" : "left",
                      },
                    ]}
                    value={formData.device_name}
                    onChangeText={(text) =>
                      setFormData({ ...formData, device_name: text })
                    }
                    placeholder={t('deviceList.enterDeviceName')}
                    placeholderTextColor={GlobalColors.mediumGrey}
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
                        textAlign: isRTL ? "right" : "left",
                      },
                    ]}
                    value={formData.device_id}
                    onChangeText={(text) =>
                      setFormData({ ...formData, device_id: text })
                    }
                    placeholder={t('deviceList.enterIMEI')}
                    placeholderTextColor={GlobalColors.mediumGrey}
                    keyboardType="numeric"
                    maxLength={15}
                  />
                </View>
                <View style={styles.buttonContainer}>
                  <CustomButton
                    pressHandler={handleSubmit}
                    title={t('deviceList.updateDevice')}
                    style={styles.loginButton}
                  />
                  <View style={styles.signupPrompt}>
                    <Pressable
                      onPress={() => {
                        const deviceToRemove = devices.find(
                          (d) => String(d.uid) === String(updateDeviceId)
                        );
                        if (deviceToRemove) {
                          handleRemovePress(deviceToRemove);
                        }
                      }}
                    >
                      <Text style={styles.linkText}>{t('deviceList.removeDevice')}</Text>
                    </Pressable>
                  </View>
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
    marginStart: 15,
    marginTop: 10,
  },
  section: {
    marginBottom: 20,
    paddingHorizontal: 10,
  },
  settingItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 20,
    borderRadius: 12,
    marginBottom: 8,
    marginHorizontal: 5,
    paddingHorizontal: 15,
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
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  settingText: {
    marginStart: 12,
    fontSize: 16,
    fontFamily: "Tajawal-Medium",
    textAlign: "left",
  },
  emptyText: {
    fontSize: 16,
    fontFamily: "Tajawal-Regular",
    color: GlobalColors.mediumGrey,
    textAlign: "center",
    marginTop: 20,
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
  disabledButton: {
    opacity: 0.5,
  },
  toggleButton: {
    backgroundColor: GlobalColors.primary,
    padding: 12,
    borderRadius: 12,
    marginHorizontal: 16,
    marginBottom: 16,
    alignItems: "center",
  },
  toggleButtonText: {
    color: "white",
    fontSize: 16,
    fontFamily: "Tajawal-Bold",
  },
});
