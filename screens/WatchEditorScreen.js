import { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
  Switch,
  Linking,
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { MaterialIcons } from "@expo/vector-icons";
import { GlobalColors } from "../styles/global";
import DateTimePicker from "@react-native-community/datetimepicker";
import Modal from "react-native-modal";
import { SharedHeader } from "../components/SharedHeader";
import { useLanguage } from "../context/LanguageContext";
import Storage from "../utils/storage";
import {
  setCustomAlarm,
  createCustomAlarm,
  getAllCustomAlarms,
  deleteCustomAlarm,
  updateCustomAlarm,
  updateDevice,
} from "../services/api";

const getLocalizedBloodTypes = (t) => [
  { value: "A+", label: "A+" },
  { value: "A-", label: "A-" },
  { value: "B+", label: "B+" },
  { value: "B-", label: "B-" },
  { value: "AB+", label: "AB+" },
  { value: "AB-", label: "AB-" },
  { value: "O+", label: "O+" },
  { value: "O-", label: "O-" }
];

const getLocalizedGender = (t) => [
  { value: "Male", label: t('editDevice.male') },
  { value: "Female", label: t('editDevice.female') }
];
const HEIGHT_OPTIONS = Array.from({ length: 271 }, (_, i) => i + 30);
const WEIGHT_OPTIONS = Array.from({ length: 146 }, (_, i) => i + 5);

export const WatchEditorScreen = () => {
  const { t, isRTL } = useLanguage();
  const navigation = useNavigation();
  const route = useRoute();
  const { deviceData, isNewDevice } = route.params || {};
  console.log("deviceData::", deviceData);
  console.log("WatchEditorScreen isRTL:", isRTL);
  const [formData, setFormData] = useState({
    watchName: "",
    watchId: "",
    gender: "",
    height: "",
    weight: "",
    bloodType: "",
    birthday: new Date(),
    address: "",
  });

  const [activeModal, setActiveModal] = useState(null);
  const [activeModalGender, setActiveModalGender] = useState(null);
  const [emergencyContacts, setEmergencyContacts] = useState([
    { id: "1", name: "", phone: "" },
  ]);
  const [centralNumber, setCentralNumber] = useState("");
  const [alarms, setAlarms] = useState([]);
  const [notificationPrefs, setNotificationPrefs] = useState({
    callNotifications: true,
    messageNotifications: true,
    healthAlerts: true,
    locationAlerts: true,
    batteryAlerts: true,
  });
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [selectedAlarmIndex, setSelectedAlarmIndex] = useState(null);
  const [isCalling, setIsCalling] = useState(false);

  useEffect(() => {
    const loadSavedPhoneNumber = async () => {
      try {
        const savedNumber = await Storage.getItem("lastPhoneNumber");
        if (savedNumber) {
          setCentralNumber(savedNumber);
        }
      } catch (error) {
        console.error("Error loading saved phone number:", error);
      }
    };

    loadSavedPhoneNumber();
    if (deviceData) {
      setFormData({
        watchName: deviceData.device_name || "",
        watchId: deviceData.device_id || "",
        gender: deviceData.gender || "",
        height: deviceData.height?.toString() || "",
        weight: deviceData.weight?.toString() || "",
        bloodType: deviceData.blood_type || "",
        birthday: deviceData.dob ? new Date(deviceData.dob) : new Date(),
        address: deviceData.address || "",
      });

      setEmergencyContacts(
        deviceData.emergency_contacts?.length > 0
          ? deviceData.emergency_contacts.map((contact) => ({
              ...contact,
              id: contact.id || Date.now().toString(),
            }))
          : [{ id: "1", name: "", phone: "" }]
      );

      setNotificationPrefs(
        deviceData.notificationPrefs || {
          callNotifications: true,
          messageNotifications: true,
          healthAlerts: true,
          locationAlerts: true,
          batteryAlerts: true,
        }
      );

      // Load alarms for this device
      loadAlarms(deviceData.device_id);
    }
  }, [deviceData]);

  useEffect(() => {
    const savePhoneNumber = async () => {
      if (centralNumber) {
        try {
          await Storage.setItem("lastPhoneNumber", centralNumber);
        } catch (error) {
          console.error("Error saving phone number:", error);
        }
      }
    };

    const timeoutId = setTimeout(savePhoneNumber, 500);
    return () => clearTimeout(timeoutId);
  }, [centralNumber]);

  const loadAlarms = (deviceId) => {
    if (!deviceId) return;

    getAllCustomAlarms(deviceId, { skip: 0, len: 2147483647 })
      .then((response) => {
        const alarmList = response?.data?.data?.list;

        if (Array.isArray(alarmList)) {
          const allAlarms = alarmList.map((alarm) => ({
            uid: alarm.uid,
            time: new Date(alarm.reminder_time),
            text: alarm.text || t('editDevice.reminder'),
            enabled: alarm.is_checked,
          }));

          setAlarms(allAlarms);
        } else {
          console.warn("Unexpected alarm data structure:", response.data);
          setAlarms([]);
        }
      })
      .catch((error) => {
        console.error("Error fetching alarms:", error.message);
        setAlarms([]);
      });
  };

  const handleUpdateAlarm = (alarmId, enabled) => {
    console.log("Updating alarm:", alarmId, "to:", enabled);

    if (!alarmId) {
      console.warn("Alarm not saved yet. Save changes first.");
      Alert.alert(t('common.info'), t('editDevice.saveChangesFirst'));
      return;
    }

    const updateData = { is_checked: enabled };

    updateCustomAlarm(alarmId, updateData)
      .then((response) => {
        console.log("Alarm updated successfully:", response);
        setAlarms((prev) =>
          prev.map((alarm) =>
            alarm.uid === alarmId ? { ...alarm, enabled } : alarm
          )
        );
      })
      .catch((error) => {
        console.error("Failed to update alarm:", error.message);
        Alert.alert(t('common.error'), t('editDevice.updateAlarmError'));
        // Revert the change in UI
        setAlarms((prev) =>
          prev.map((alarm) =>
            alarm.uid === alarmId ? { ...alarm, enabled: !enabled } : alarm
          )
        );
      });
  };

  const handleDeleteAlarm = (alarmId) => {
    deleteCustomAlarm(alarmId)
      .then((response) => {
        console.log("Alarm deleted successfully:", response);
        setAlarms((prev) => prev.filter((alarm) => alarm.uid !== alarmId));
        Alert.alert(t('common.success'), t('editDevice.deleteAlarmSuccess'));
      })
      .catch((error) => {
        console.error("Failed to delete alarm:", error.message);
        Alert.alert(t('common.error'), t('editDevice.deleteAlarmError'));
      });
  };

  const handleSave = () => {
    if (!deviceData || !deviceData.uid) {
      Alert.alert(t('common.error'), t('editDevice.deviceInfoMissing'));
      return;
    }

    const deviceId = formData.watchId;
    const deviceUid = deviceData.uid;

    const watchDetailsToSave = {
      root_user: deviceData.root_user || "",
      device_id: deviceId,
      device_name: formData.watchName || t('editDevice.defaultDeviceName'),
      gender: formData.gender || "",
      dob: formData.birthday ? formData.birthday.toISOString() : "",
      height: formData.height || 0,
      weight: formData.weight || 0,
      blood_type: formData.bloodType || "",
      address: formData.address || "",
      emergency_contacts: emergencyContacts.map((contact) => ({
        id: contact.id || String(Date.now()),
        name: contact.name || "",
        phone: contact.phone || "", // Keep phone field name as expected by API
      })),
      notificationPrefs: notificationPrefs,
    };

    if (centralNumber && !centralNumber.startsWith("+")) {
      Alert.alert(
        "Error",
        t('editDevice.invalidPhoneNumber')
      );
      return;
    }

    // Save phone number separately
    Storage.setItem("lastPhoneNumber", centralNumber);

    // Update device details
    updateDevice(deviceUid, watchDetailsToSave)
      .then((response) => {
        console.log("Device updated successfully:", response);

        // Update local storage with the new device data
        return Storage.getItem("loginUserData")
          .then((userDataJson) => {
            const userData = typeof userDataJson === "string" ? JSON.parse(userDataJson) : userDataJson;
            if (userData && userData.devices) {
              const updatedUserData = {
                ...userData,
                devices: userData.devices.map(device =>
                  device.uid === deviceUid ? { ...device, ...watchDetailsToSave } : device
                ),
              };
              return Storage.setItem("loginUserData", JSON.stringify(updatedUserData));
            }
            return Promise.resolve();
          })
          .then(() => {
            // Update alarms
            const alarmPromises = alarms.map((alarm) => {
              const reminderTime = alarm.time
                .toLocaleString("en-US", {
                  month: "2-digit",
                  day: "2-digit",
                  year: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                  hour12: false,
                })
                .replace(",", "");

              if (alarm.uid) {
                return updateCustomAlarm(alarm.uid, {
                  is_checked: alarm.enabled,
                });
              } else {
                // Create new alarm
                return createCustomAlarm({
                  device_id: deviceId,
                  reminder_time: reminderTime,
                  text: alarm.text,
                });
              }
            });

            return Promise.all(alarmPromises);
          });
      })
      .then(() => {
        Alert.alert(t('common.success'), t('editDevice.saveSuccess'));
        navigation.goBack();
      })
      .catch((error) => {
        console.error("Error saving device details:", error);
        Alert.alert(t('common.error'), t('editDevice.saveError') + error.message);
      });
  };

  const handleCallDevice = () => {
    const phoneNumber = centralNumber;
    if (!phoneNumber || !/^\+?\d{10,15}$/.test(phoneNumber)) {
      Alert.alert(t('common.error'), t('editDevice.emergencyContactError'));
      return;
    }
    const url = `tel:${phoneNumber}`;
    Linking.openURL(url).catch(() => {
      Alert.alert(t('common.error'), t('editDevice.dialerError'));
    });
  };

  const handleDateChange = (event, selectedDate) => {
    // First check if a date was selected
    if (selectedDate) {
      setFormData((prev) => ({ ...prev, birthday: selectedDate }));
    }
    // Then close the modal regardless of whether a date was selected or not
    setActiveModal(null);
  };

  const handleTimeChange = (event, selectedTime) => {
    if (selectedTime && selectedAlarmIndex !== null) {
      const newAlarms = [...alarms];
      newAlarms[selectedAlarmIndex].time = selectedTime;
      setAlarms(newAlarms);
    }
    setShowTimePicker(false);
    setSelectedAlarmIndex(null);
  };

  const addEmergencyContact = () => {
    if (emergencyContacts.length < 5) {
      setEmergencyContacts([
        ...emergencyContacts,
        { id: Date.now().toString(), name: "", phone: "" },
      ]);
    }
  };

  const deleteEmergencyContact = (id) => {
    if (emergencyContacts.length > 1) {
      setEmergencyContacts(
        emergencyContacts.filter((contact) => contact.id !== id)
      );
    }
  };

  const renderHeightPicker = () => (
    <Modal
      isVisible={activeModal === "height"}
      onBackdropPress={() => setActiveModal(null)}
      style={styles.modal}
    >
      <View style={[styles.modalContent, { backgroundColor: "white" }]}>
        <Text style={[styles.modalTitle, { color: GlobalColors.darkGrey }]}>
          {t("editDevice.selectHeight")}
        </Text>
        <ScrollView style={styles.pickerScrollView}>
          {HEIGHT_OPTIONS.map((height, index) => (
            <TouchableOpacity
              key={index}
              style={[
                styles.pickerItem,
                formData.height === height.toString() &&
                  styles.pickerItemSelected,
              ]}
              onPress={() => {
                setFormData((prev) => ({ ...prev, height: height.toString() }));
                setActiveModal(null);
              }}
            >
              <Text
                style={[
                  styles.pickerItemText,
                  formData.height === height.toString() &&
                    styles.pickerItemTextSelected,
                ]}
              >
                {height} cm
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );

  const renderWeightPicker = () => (
    <Modal
      isVisible={activeModal === "weight"}
      onBackdropPress={() => setActiveModal(null)}
      style={styles.modal}
    >
      <View style={[styles.modalContent, { backgroundColor: "white" }]}>
        <Text style={[styles.modalTitle, { color: GlobalColors.darkGrey }]}>
          {t("editDevice.selectWeight")}
        </Text>
        <ScrollView style={styles.pickerScrollView}>
          {WEIGHT_OPTIONS.map((weight, index) => (
            <TouchableOpacity
              key={index}
              style={[
                styles.pickerItem,
                formData.weight === weight.toString() &&
                  styles.pickerItemSelected,
              ]}
              onPress={() => {
                setFormData((prev) => ({ ...prev, weight: weight.toString() }));
                setActiveModal(null);
              }}
            >
              <Text
                style={[
                  styles.pickerItemText,
                  formData.weight === weight.toString() &&
                    styles.pickerItemTextSelected,
                ]}
              >
                {weight} kg
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );

  const renderDatePicker = () => (
    <Modal
      isVisible={activeModal === "date"}
      onBackdropPress={() => setActiveModal(null)}
      style={styles.modal}
    >
      <View style={[styles.modalContent, { backgroundColor: "white" }]}>
        <Text style={[styles.modalTitle, { color: GlobalColors.darkGrey }]}>
          {t("editDevice.selectBirthday")}
        </Text>
        <DateTimePicker
          value={formData.birthday}
          mode="date"
          display="spinner"
          maximumDate={new Date()}
          onChange={handleDateChange}
        />
      </View>
    </Modal>
  );

  const renderBloodTypePicker = () => (
    <Modal
      isVisible={activeModal === "bloodType"}
      onBackdropPress={() => setActiveModal(null)}
      style={styles.modal}
    >
      <View style={[styles.modalContent, { backgroundColor: "white" }]}>
        <Text style={[styles.modalTitle, { color: GlobalColors.darkGrey }]}>
          {t("editDevice.selectBloodType")}
        </Text>
        <View style={styles.bloodTypeGrid}>
          {getLocalizedBloodTypes(t).map((type, index) => (
            <TouchableOpacity
              key={index}
              style={[
                styles.bloodTypeButton,
                formData.bloodType === type.value && styles.selectedBloodType,
              ]}
              onPress={() => {
                setFormData((prev) => ({ ...prev, bloodType: type.value }));
                setActiveModal(null);
              }}
            >
              <Text
                style={[
                  styles.bloodTypeText,
                  formData.bloodType === type.value && styles.selectedBloodTypeText,
                ]}
              >
                {type.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </Modal>
  );

  const renderGenderPicker = () => (
    <Modal
      isVisible={activeModalGender === "gender"}
      onBackdropPress={() => setActiveModalGender(null)}
      style={styles.modal}
    >
      <View style={[styles.modalContentGender, { backgroundColor: "white" }]}>
        <Text style={[styles.modalTitle, { color: GlobalColors.darkGrey }]}>
          {t("editDevice.selectGender")}
        </Text>
        <View style={styles.genderGrid}>
          {getLocalizedGender(t).map((type, index) => (
            <TouchableOpacity
              key={index}
              style={[
                styles.genderButton,
                formData.gender === type.value && styles.selectedGender,
              ]}
              onPress={() => {
                setFormData((prev) => ({ ...prev, gender: type.value }));
                setActiveModalGender(null);
              }}
            >
              <Text
                style={[
                  styles.genderText,
                  formData.gender === type.value && styles.selectedGenderText,
                ]}
              >
                {type.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </Modal>
  );

  const handleDelete = () => {
    Alert.alert(
      t('editDevice.removeDeviceTitle'),
      t('editDevice.removeDeviceMessage'),
      [
        {
          text: t('common.cancel'),
          style: "cancel",
        },
        {
          text: t('common.delete'),
          style: "destructive",
          onPress: () => {
            Storage.removeItem("defaultDevice")
              .then(() => {
                navigation.reset({
                  index: 0,
                  routes: [{ name: "TabNavigator" }],
                });
              })
              .catch((error) => {
                console.error("handleDelete - error:", error.message);
                Alert.alert(t('common.error'), t('editDevice.removeDeviceError'));
              });
          },
        },
      ]
    );
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: GlobalColors.background,
        },
      ]}
    >
      <SharedHeader
        title={isNewDevice ? t('editDevice.setupDevice') : t("editDevice.title")}
        showBackButton
        onBackPress={() => navigation.goBack()}
        rightIcon="check"
        onRightPress={handleSave}
      />

      <ScrollView style={styles.content}>
        {/* Device Info Card */}
        <View style={[styles.card, { backgroundColor: "white" }]}>
          <View style={[styles.cardHeader, { flexDirection: isRTL ? "row" : "row" }]}>
            <MaterialIcons
              name="watch"
              size={24}
              color={GlobalColors.primary}
            />
            <Text
              style={[
                styles.cardTitle,
                {
                  color: GlobalColors.darkGrey,
                  textAlign: isRTL ? "right" : "left",
                  
                },
              ]}
            >
              {t("editDevice.deviceInformation")}
            </Text>
          </View>
          <View style={styles.inputGroup}>
            <Text
              style={[
                styles.inputLabel,
                {
                  color: GlobalColors.mediumGrey,
                  // width: "100%",
                  writingDirection: isRTL ? "rtl" : "ltr",
                  alignSelf: isRTL ? "flex-start" : "flex-start",
                },
              ]}
            >
              {t("editDevice.deviceName")}
            </Text>
            <TextInput
              style={[
                styles.inputFull,
                {
                  textAlign: isRTL ? "right" : "left",
                  backgroundColor: GlobalColors.background,
                  color: GlobalColors.darkGrey,
                  alignSelf: isRTL ? "flex-start" : "flex-start",
                },
              ]}
              value={formData.watchName}
              onChangeText={(text) =>
                setFormData({ ...formData, watchName: text })
              }
              placeholder={t('editDevice.enterDeviceName')}
              placeholderTextColor={GlobalColors.mediumGrey}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text
              style={[
                styles.inputLabel,
                {
                  color: GlobalColors.mediumGrey,
                  // width: "100%",
                  writingDirection: isRTL ? "rtl" : "ltr",
                  alignSelf: isRTL ? "flex-start" : "flex-start",
                },
              ]}
            >
              {t("editDevice.imeiNumber")}
            </Text>
            <Text
              style={[
                styles.imeiText,
                {
                  color: GlobalColors.darkGrey,
                  // width: "100%",
                  writingDirection: isRTL ? "rtl" : "ltr",
                   alignSelf: isRTL ? "flex-start" : "flex-start",
                },
              ]}
            >
              {formData.watchId}
            </Text>
          </View>
          <View style={styles.inputGroup}>
            <Text
              style={[
                styles.inputLabel,
                {
                  color: GlobalColors.mediumGrey,
                  // width: "100%",
                  writingDirection: isRTL ? "rtl" : "ltr",
                   alignSelf: isRTL ? "flex-start" : "flex-start",
                },
              ]}
            >
              {t("editDevice.phoneNumber")}
            </Text>
            <TextInput
              style={[
                styles.inputFull,
                {
                  backgroundColor: GlobalColors.background,
                  color: GlobalColors.darkGrey,
                  textAlign: isRTL ? "right" : "left",
                },
              ]}
              value={centralNumber}
              onChangeText={setCentralNumber}
              placeholder={t('editDevice.enterPhoneNumber')}
              keyboardType="phone-pad"
              placeholderTextColor={GlobalColors.mediumGrey}
            />
          </View>
          <TouchableOpacity
            style={[
              styles.callButton,
              { backgroundColor: GlobalColors.primary + "15" },
              isCalling && styles.disabledButton,
            ]}
            onPress={handleCallDevice}
            disabled={isCalling}
          >
            <MaterialIcons
              name="phone"
              size={24}
              color={GlobalColors.primary}
            />
            <Text
              style={[styles.callButtonText, { color: GlobalColors.primary }]}
            >
              {isCalling ? t('editDevice.calling') : t("editDevice.callDevice")}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Personal Info Card */}
        <View style={[styles.card, { backgroundColor: "white" }]}>
          <View style={[styles.cardHeader, { flexDirection: isRTL ? "row" : "row" }]}>
            <MaterialIcons
              name="person"
              size={24}
              color={GlobalColors.primary}
            />
            <Text
              style={[
                styles.cardTitle,
                {
                  color: GlobalColors.darkGrey,
                  textAlign: isRTL ? "right" : "left",
                },
              ]}
            >
              {t("editDevice.personalInformation")}
            </Text>
          </View>

          {/* Birthday Picker */}
          <TouchableOpacity
            style={[styles.pickerButton, { flexDirection: isRTL ? "row" : "row" }]}
            onPress={() => setActiveModal("date")}
          >
            <View style={{ alignItems: isRTL ? "flex-end" : "flex-start" }}>
              <Text
                style={[
                  styles.pickerLabel,
                  {
                    color: GlobalColors.mediumGrey,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {t("editDevice.birthday")}
              </Text>
              <Text
                style={[
                  styles.pickerValue,
                  {
                    color: GlobalColors.darkGrey,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {formData.birthday.toLocaleDateString()}
              </Text>
            </View>
            <MaterialIcons
              name="calendar-today"
              size={20}
              color={GlobalColors.mediumGrey}
            />
          </TouchableOpacity>

          {/* Height Picker */}
          <TouchableOpacity
            style={[styles.pickerButton, { flexDirection: isRTL ? "row-reverse" : "row" }]}
            onPress={() => setActiveModal("height")}
          >
            <View style={{ flex: 1, alignItems: isRTL ? "flex-end" : "flex-start" }}>
              <Text
                style={[
                  styles.pickerLabel,
                  {
                    color: GlobalColors.mediumGrey,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {t("editDevice.height")}
              </Text>
              <Text
                style={[
                  styles.pickerValue,
                  {
                    color: GlobalColors.darkGrey,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {formData.height ? `${formData.height} cm` : t('editDevice.selectHeightPlaceholder')}
              </Text>
            </View>
            <MaterialIcons
              name="straighten"
              size={20}
              color={GlobalColors.mediumGrey}
            />
          </TouchableOpacity>

          {/* Weight Picker */}
          <TouchableOpacity
            style={[styles.pickerButton, { flexDirection: isRTL ? "row-reverse" : "row" }]}
            onPress={() => setActiveModal("weight")}
          >
            <View style={{ flex: 1, alignItems: isRTL ? "flex-end" : "flex-start" }}>
              <Text
                style={[
                  styles.pickerLabel,
                  {
                    color: GlobalColors.mediumGrey,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {t("editDevice.weight")}
              </Text>
              <Text
                style={[
                  styles.pickerValue,
                  {
                    color: GlobalColors.darkGrey,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {formData.weight ? `${formData.weight} kg` : "Select weight"}
              </Text>
            </View>
            <MaterialIcons
              name="fitness-center"
              size={20}
              color={GlobalColors.mediumGrey}
            />
          </TouchableOpacity>

          {/* Blood Type Picker */}
          <TouchableOpacity
            style={[styles.pickerButton, { flexDirection: isRTL ? "row-reverse" : "row" }]}
            onPress={() => setActiveModal("bloodType")}
          >
            <View style={{ flex: 1, alignItems: isRTL ? "flex-end" : "flex-start" }}>
              <Text
                style={[
                  styles.pickerLabel,
                  {
                    color: GlobalColors.mediumGrey,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {t("editDevice.bloodType")}
              </Text>
              <Text
                style={[
                  styles.pickerValue,
                  {
                    color: GlobalColors.darkGrey,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {formData.bloodType || t('editDevice.selectBloodType')}
              </Text>
            </View>
            <MaterialIcons
              name="opacity"
              size={20}
              color={GlobalColors.mediumGrey}
            />
          </TouchableOpacity>

          {/* Gender Picker */}
          <TouchableOpacity
            style={[styles.pickerButton, { flexDirection: isRTL ? "row-reverse" : "row" }]}
            onPress={() => setActiveModalGender("gender")}
          >
            <View style={{ flex: 1, alignItems: isRTL ? "flex-end" : "flex-start" }}>
              <Text
                style={[
                  styles.pickerLabel,
                  {
                    color: GlobalColors.mediumGrey,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {t("editDevice.gender")}
              </Text>
              <Text
                style={[
                  styles.pickerValue,
                  {
                    color: GlobalColors.darkGrey,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {formData.gender || t('editDevice.selectGender')}
              </Text>
            </View>
            <MaterialIcons
              name="transgender"
              size={20}
              color={GlobalColors.mediumGrey}
            />
          </TouchableOpacity>

          {/* Address Input */}
          <View style={styles.inputGroup}>
            <Text
              style={[
                styles.inputLabel,
                {
                  color: GlobalColors.mediumGrey,
                  marginTop:10,
                  width: "100%",
                  writingDirection: isRTL ? "rtl" : "ltr",
                  textAlign: isRTL ? "left" : "left",
                },
              ]}
            >
              {t("editDevice.address")}
            </Text>
            <TextInput
              style={[
                styles.inputFull,
                styles.addressInput,
                {
                  backgroundColor: GlobalColors.background,
                  color: GlobalColors.darkGrey,
                  textAlign: isRTL ? "right" : "left",
                },
              ]}
              value={formData.address}
              onChangeText={(text) =>
                setFormData({ ...formData, address: text })
              }
              placeholder={t('editDevice.enterAddress')}
              placeholderTextColor={GlobalColors.mediumGrey}
              multiline
              numberOfLines={3}
            />
          </View>
        </View>

        {/* Emergency Contacts Card */}
        <View style={[styles.card, { backgroundColor: "white" }]}>
          <View style={[styles.cardHeader, { flexDirection: isRTL ? "row" : "row" }]}>
            <MaterialIcons
              name="contacts"
              size={24}
              color={GlobalColors.primary}
            />
            <Text
              style={[
                styles.cardTitle,
                {
                  color: GlobalColors.darkGrey,
                  textAlign: isRTL ? "right" : "left",
                },
              ]}
            >
              {t("editDevice.emergencyContacts")}
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.addButton,
              { backgroundColor: GlobalColors.primary + "15" },
              emergencyContacts.length >= 5 && styles.disabledButton,
            ]}
            onPress={addEmergencyContact}
            disabled={emergencyContacts.length >= 5}
          >
            <MaterialIcons
              name="person-add"
              size={24}
              color={GlobalColors.primary}
            />
            <Text
              style={[styles.addButtonText, { color: GlobalColors.primary }]}
            >
              {t("editDevice.addEmergencyContact")}
            </Text>
          </TouchableOpacity>

          {emergencyContacts.map((contact, index) => (
            <View key={contact.id} style={styles.contactContainer}>
              <View style={[styles.contactHeader, { flexDirection: isRTL ? "row" : "row" }]}>
                <View style={styles.contactNumberBadge}>
                  <Text style={styles.contactNumberText}>{index + 1}</Text>
                </View>
                {emergencyContacts.length > 1 && (
                  <TouchableOpacity
                    style={styles.deleteContactButton}
                    onPress={() => deleteEmergencyContact(contact.id)}
                  >
                    <MaterialIcons
                      name="delete-outline"
                      size={24}
                      color={GlobalColors.error}
                    />
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.contactInputGroup}>
                <View style={[styles.inputWrapper, { flexDirection: isRTL ? "row" : "row" }]}>
                  <MaterialIcons
                    name="person-outline"
                    size={20}
                    color={GlobalColors.mediumGrey}
                    style={styles.inputIcon}
                  />
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: GlobalColors.background,
                        color: GlobalColors.darkGrey,
                        textAlign: isRTL ? "right" : "left",
                      },
                    ]}
                    value={contact.name}
                    onChangeText={(text) => {
                      const newContacts = [...emergencyContacts];
                      newContacts[index].name = text;
                      setEmergencyContacts(newContacts);
                    }}
                    placeholder={t('editDevice.contactName')}
                    placeholderTextColor={GlobalColors.mediumGrey}
                  />
                </View>

                <View style={[styles.inputWrapper, { flexDirection: isRTL ? "row" : "row" }]}>
                  <MaterialIcons
                    name="phone"
                    size={20}
                    color={GlobalColors.mediumGrey}
                    style={styles.inputIcon}
                  />
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: GlobalColors.background,
                        color: GlobalColors.darkGrey,
                        textAlign: isRTL ? "right" : "left",
                      },
                    ]}
                    value={contact.phone}
                    onChangeText={(text) => {
                      const newContacts = [...emergencyContacts];
                      newContacts[index].phone = text;
                      setEmergencyContacts(newContacts);
                    }}
                    placeholder={t('editDevice.contactPhoneNumber')}
                    keyboardType="phone-pad"
                    placeholderTextColor={GlobalColors.mediumGrey}
                  />
                </View>
              </View>
            </View>
          ))}
        </View>

        {/* Alarm Settings Card */}
        <View style={[styles.card, { backgroundColor: "white" }]}>
          <View style={[styles.cardHeader, { flexDirection: isRTL ? "row" : "row" }]}>
            <MaterialIcons
              name="alarm"
              size={24}
              color={GlobalColors.primary}
            />
            <Text
              style={[
                styles.cardTitle,
                {
                  color: GlobalColors.darkGrey,
                  textAlign: isRTL ? "right" : "left",
                },
              ]}
            >
              {t("editDevice.alarmSettings")}
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.addButton,
              { backgroundColor: GlobalColors.primary + "15" },
            ]}
            onPress={() => {
              const newAlarm = {
                time: new Date(),
                enabled: false,
                text: "Reminder",
                days: [],
              };

              // Add the new alarm to local state for immediate UI update
              setAlarms([...alarms, newAlarm]);

              // Show success message
              Alert.alert(t('common.success'), t('editDevice.alarmAdded'));
            }}
          >
            <MaterialIcons
              name="add-alarm"
              size={24}
              color={GlobalColors.primary}
            />
            <Text
              style={[styles.addButtonText, { color: GlobalColors.primary }]}
            >
              {t("editDevice.addAlarm")}
            </Text>
          </TouchableOpacity>

          {alarms.map((alarm, index) => (
            <View
              key={alarm.uid || index}
              style={[
                styles.alarmItem,
                {
                  backgroundColor: "rgba(0, 0, 0, 0.02)",
                  flexDirection: isRTL ? "row" : "row",
                },
              ]}
            >
              <TouchableOpacity
                style={styles.alarmTimeContainer}
                onPress={() => {
                  setSelectedAlarmIndex(index);
                  setShowTimePicker(true);
                }}
              >
                <MaterialIcons
                  name="access-time"
                  size={24}
                  color={GlobalColors.primary}
                />
                <Text style={styles.alarmTime}>
                  {alarm.time.toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </Text>
              </TouchableOpacity>

              <View style={styles.alarmActions}>
                <Switch
                  value={alarm.enabled}
                  onValueChange={(value) => {
                    const newAlarms = [...alarms];
                    newAlarms[index].enabled = value;
                    setAlarms(newAlarms);
                    handleUpdateAlarm(alarm.uid, value);
                  }}
                />
                <TouchableOpacity
                  style={styles.deleteAlarmButton}
                  onPress={() => {
                    if (alarm.uid) {
                      handleDeleteAlarm(alarm.uid);
                    } else {
                      setAlarms((prev) => prev.filter((_, i) => i !== index));
                    }
                  }}
                >
                  <MaterialIcons
                    name="delete-outline"
                    size={24}
                    color={GlobalColors.error}
                  />
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>

        {/* Notification Preferences Card */}
        <View style={[styles.card, { backgroundColor: "white" }]}>
          <View style={[styles.cardHeader, { flexDirection: isRTL ? "row" : "row" }]}>
            <MaterialIcons
              name="notifications"
              size={24}
              color={GlobalColors.primary}
            />
            <Text
              style={[
                styles.cardTitle,
                {
                  color: GlobalColors.darkGrey,
                  textAlign: isRTL ? "right" : "left",
                },
              ]}
            >
              {t("editDevice.notificationPreferences")}
            </Text>
          </View>

          {Object.entries(notificationPrefs).map(([key, value], index) => (
            <View key={index} style={[styles.notificationItem, { flexDirection: isRTL ? "row" : "row" }]}>
              <Text
                style={[
                  styles.notificationLabel,
                  {
                    color: GlobalColors.darkGrey,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {t(`editDevice.${key}`)}
              </Text>
              <Switch
                value={value}
                onValueChange={(newValue) =>
                  setNotificationPrefs((prev) => ({ ...prev, [key]: newValue }))
                }
              />
            </View>
          ))}
        </View>
      </ScrollView>

      {renderHeightPicker()}
      {renderWeightPicker()}
      {renderDatePicker()}
      {renderBloodTypePicker()}
      {renderGenderPicker()}

      {showTimePicker && (
        <DateTimePicker
          value={
            selectedAlarmIndex !== null
              ? alarms[selectedAlarmIndex].time
              : new Date()
          }
          mode="time"
          is24Hour={false}
          display="spinner"
          onChange={handleTimeChange}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  callButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    borderRadius: 12,
    marginVertical: 12,
    gap: 8,
  },
  callButtonText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 16,
  },
  disabledButton: {
    opacity: 0.5,
  },
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    padding: 16,
  },
  card: {
    borderRadius: 16,
    marginBottom: 16,
    padding: 20,
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 1.41,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
  },
  cardTitle: {
    fontSize: 20,
    fontFamily: "Tajawal-Bold",
    marginStart: 12,
  },
  inputGroup: {
    marginBottom: 10,
    width: "100%",
  },
  inputLabel: {
    fontSize: 14,
    fontFamily: "Tajawal-Medium",
    // marginBottom: 4,
    opacity: 0.7,
  },
  input: {
    padding: 16,
    borderRadius: 12,
    fontFamily: "Tajawal-Regular",
    fontSize: 16,
    backgroundColor: "rgba(0, 0, 0, 0.05)",
  },
  inputFull: {
    paddingVertical: 12,
    borderRadius: 12,
    fontFamily: "Tajawal-Regular",
    fontSize: 16,
    backgroundColor: "rgba(0, 0, 0, 0.05)",
    width: "100%",
  },
  addressInput: {
    height: 100,
    textAlignVertical: "top",
  },
  imeiText: {
    fontSize: 16,
    fontFamily: "Tajawal-Medium",
    paddingVertical: 12,
  },
  pickerButton: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    backgroundColor: "rgba(0, 0, 0, 0.05)",
    borderRadius: 12,
    marginBottom: 12,
  },
  pickerLabel: {
    fontSize: 14,
    fontFamily: "Tajawal-Regular",
    marginBottom: 4,
    opacity: 0.7,
  },
  pickerValue: {
    fontSize: 16,
    fontFamily: "Tajawal-Bold",
  },
  deleteButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    borderRadius: 12,
    marginTop: 8,
    marginBottom: 32,
    backgroundColor: "rgba(255, 59, 48, 0.1)",
  },
  deleteButtonText: {
    marginStart: 8,
    fontSize: 16,
    fontFamily: "Tajawal-Bold",
    color: GlobalColors.error,
  },
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    borderRadius: 12,
    marginVertical: 12,
    gap: 8,
  },
  addButtonText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 16,
  },
  alarmItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
  },
  alarmTimeContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  alarmTime: {
    fontSize: 20,
    fontFamily: "Tajawal-Bold",
    color: GlobalColors.primary,
  },
  alarmActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  deleteAlarmButton: {
    padding: 4,
  },
  notificationItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    backgroundColor: "rgba(0, 0, 0, 0.05)",
    borderRadius: 12,
    marginBottom: 12,
  },
  notificationLabel: {
    fontSize: 16,
    fontFamily: "Tajawal-Regular",
  },
  contactContainer: {
    marginBottom: 20,
    backgroundColor: "rgba(0, 0, 0, 0.02)",
    borderRadius: 16,
    padding: 16,
  },
  contactHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  contactNumberBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: GlobalColors.primary + "20",
    justifyContent: "center",
    alignItems: "center",
  },
  contactNumberText: {
    color: GlobalColors.primary,
    fontFamily: "Tajawal-Bold",
    fontSize: 14,
  },
  deleteContactButton: {
    padding: 4,
  },
  contactInputGroup: {
    gap: 12,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.05)",
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  inputIcon: {
    marginEnd: 8,
  },
  inputIconRTL: {
    marginStart: 8,
  },
  input: {
    flex: 1,
    padding: 12,
    fontFamily: "Tajawal-Regular",
    fontSize: 16,
  },
  disabledButton: {
    opacity: 0.5,
  },
  modal: {
    margin: 0,
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: "white",
    padding: 20,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    minHeight: 300,
  },
  modalContentGender: {
    backgroundColor: "white",
    padding: 20,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    minHeight: 150,
  },
  modalTitle: {
    fontSize: 20,
    fontFamily: "Tajawal-Bold",
    color: GlobalColors.darkGrey,
    marginBottom: 20,
    textAlign: "center",
  },
  bloodTypeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    paddingHorizontal: 20,
  },
  genderGrid: {
    flexDirection: "row",
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 20,
  },
  bloodTypeButton: {
    width: "23%",
    aspectRatio: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.05)",
    borderRadius: 12,
    marginBottom: 10,
  },
  genderButton: {
    flex: 1,
    padding: 16,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.05)",
    borderRadius: 12,
  },
  selectedBloodType: {
    backgroundColor: GlobalColors.primary,
  },
  selectedGender: {
    backgroundColor: GlobalColors.primary,
  },
  bloodTypeText: {
    fontSize: 16,
    fontFamily: "Tajawal-Bold",
    color: GlobalColors.darkGrey,
  },
  genderText: {
    fontSize: 16,
    fontFamily: "Tajawal-Bold",
    color: GlobalColors.darkGrey,
  },
  selectedBloodTypeText: {
    color: "white",
  },
  selectedGenderText: {
    color: "white",
  },
  pickerScrollView: {
    maxHeight: 300,
  },
  pickerItem: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(0, 0, 0, 0.1)",
    alignItems: "center",
  },
  pickerItemSelected: {
    backgroundColor: GlobalColors.primary + "15",
  },
  pickerItemText: {
    fontSize: 16,
    fontFamily: "Tajawal-Medium",
    color: GlobalColors.darkGrey,
  },
  pickerItemTextSelected: {
    color: GlobalColors.primary,
    fontFamily: "Tajawal-Bold",
  },
});
