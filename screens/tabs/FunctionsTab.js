import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  SafeAreaView,
  Alert,
  Switch,
  Image,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
  Modal,
  I18nManager,
} from "react-native";
import { Text, Button, Dialog, Portal } from "react-native-paper";
import { useData } from "../../context/DataContext";
import { GlobalColors } from "../../styles/global";
import { SharedHeader } from "../../components/SharedHeader";
import FunctionGrid, {
  CATEGORY_OF,
  TOGGLE_COMMANDS,
  ACTION_COMMANDS,
} from "../../components/FunctionGrid";
import FunctionDetailPage from "../../components/FunctionDetailPage";
import { UI, CATEGORY_COLORS } from "../../styles/ui";
import {
  MaterialCommunityIcons,
  MaterialIcons,
  Ionicons,
  FontAwesome5,
  Feather,
} from "@expo/vector-icons";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import {
  sendFactoryResetCommand,
  sendLocationCommand,
  sendPowerOffCommand,
  sendFindDeviceCommand,
  setUploadInterval,
  setSosNumber,
  setAdminNumber,
  setWakeupAlarm,
  setPhoneBook,
  setSilentModeSchedule,
  setAutoAnswer,
  setHeartRateInterval,
  setTemperatureFrequency,
  setFallDetection,
  setStrangerCall,
  setMedicationAlarm,
  setSleepAlarm,
  setDrinkRemindAlarm,
  setSedentaryAlarm,
  setDevMessage,
  setCustomAlarm,
  setDetachAlert,
  setFlipDetection,
  setLowBatterySmsConfig,
  setPowerConfig,
  setReminderAlarm,
  setBloodPressureFrequency,
  setOxygenFrequency,
  setSosSmsAlertSwitch,
  setStepCounting,
  getVersion,
  sendResetCommand,
  getDrinkReminderSettings,
  getDrinkRemindAlarmState,
  getFallDetectionState,
  getSosSmsAlertSwitchState,
  getStrangerCallSwitchState,
  getAutoAnswerSwitchState,
  getLowBatterySmsConfigState,
  getDetachAlertSwitchState,
  getStepCountingSwitchState,
  getDevMessageSwitchState,
  getUploadIntervalConfigState,
  getHeartRateIntervalState,
  getTemperatureFrequencyState,
  getBloodPressureFrequencyState,
  getOxygenFrequencyState,
  getSosNumberConfigState,
  getPhoneBookState,
  getFlipState,
  getMedicationAlarmState,
  setFallSensi,
  getFallSensState,
  getSedentaryAlarmState,
  getSilentModeScheduleState,
  getSleepAlarmState,
  getReminderState,
  getWakeupAlarmState,
  getCentralState,
  getPowerState,
} from "../../services/api";
import DateTimePicker from "@react-native-community/datetimepicker";
import Storage from "../../utils/storage";
import { useLanguage } from "../../context/LanguageContext";
import { IntervalPicker, isValidInterval } from "../../components/IntervalPicker";

export const FunctionsTab = () => {
  const navigation = useNavigation();
  const {
    sendCommand,
    commandList,
    commandListLoading,
    fetchCommandList,
    isInitialLoad,
    deviceData,
  } = useData();
  const [deviceImei, setDeviceImei] = useState(null);
  const [loadingImei, setLoadingImei] = useState(true);
  const { t, isRTL } = useLanguage();

  useFocusEffect(
    useCallback(() => {
      const fetchDeviceImei = async () => {
        try {
          setLoadingImei(true);
          const loginUserData = await Storage.getItem("loginUserData");
          let userData = loginUserData;
          if (typeof loginUserData === "string") {
            try {
              userData = JSON.parse(loginUserData);
            } catch (parseError) {
              console.error(
                "FunctionsTab - Error parsing loginUserData:",
                parseError.message
              );
              throw new Error("Invalid user data format");
            }
          }

          if (!userData?.devices?.length || !userData.devices[0]?.device_id) {
            console.warn(
              "FunctionsTab - No devices or device_id found in loginUserData"
            );
            setDeviceImei("");
            return;
          }

          const defaultDeviceUid = await Storage.getItem("defaultDevice");
          let selectedDevice = userData.devices[0];

          if (defaultDeviceUid) {
            const foundDevice = userData.devices.find(
              (device) => String(device.uid) === String(defaultDeviceUid)
            );
            if (foundDevice) {
              selectedDevice = foundDevice;
            } else {
              console.warn(
                "FunctionsTab - Default device UID not found in devices array"
              );
            }
          }

          setDeviceImei(String(selectedDevice.device_id));
          console.log(
            "FunctionsTab - deviceImei from Storage:",
            selectedDevice.device_id
          );
        } catch (error) {
          console.error(
            "FunctionsTab - Error fetching deviceImei:",
            error.message
          );
          setDeviceImei("");
        } finally {
          setLoadingImei(false);
        }
      };
      fetchDeviceImei();
    }, [])
  );

  useEffect(() => {
    console.log(
      "FunctionsTab - deviceImei:",
      deviceImei,
      "isInitialLoad:",
      isInitialLoad
    );
    if (deviceImei && !isInitialLoad && !loadingImei) {
      // fetchCommandList();
    }
  }, [deviceImei, isInitialLoad, loadingImei]);

  useEffect(() => {
    console.log(
      "FunctionsTab - deviceImei:",
      deviceImei,
      "isInitialLoad:",
      isInitialLoad
    );
    if (deviceImei && !isInitialLoad && !loadingImei) {
      fetchCommandList();
    }
  }, [deviceImei, isInitialLoad, loadingImei]);

  const [selectedCommand, setSelectedCommand] = useState(null);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState(null);
  const [responseVisible, setResponseVisible] = useState(false);
  const [sosNumbers, setSosNumbers] = useState(["", ""]);
  const [centerNumber, setCenterNumber] = useState("");
  console.log("centerNumber", centerNumber);
  const [alarms, setAlarms] = useState([
    { time: new Date(), switch: "1", frequency: "2" },
  ]);
  const [gpsInterval, setGpsInterval] = useState("");
  const [hrInterval, setHrInterval] = useState("");
  const [tempInterval, setTempInterval] = useState("");
  const [phoneNumbers, setPhoneNumbers] = useState([{ name: "", phone: "" }]);
  const [silentSchedules, setSilentSchedules] = useState([
    { 
      startTime: new Date(), 
      endTime: new Date(), 
      switch: "1", 
      days: "0111110" 
    },
  ]);
  const [autoAnswerSwitch, setAutoAnswerSwitch] = useState(false);
  // console.log("autoAnswerSwitch",autoAnswerSwitch);
  const [drinkInterval, setDrinkInterval] = useState("");
  const [drinkEnable, setDrinkEnable] = useState(false);
  const [sedentaryInterval, setSedentaryInterval] = useState("");
  const [sedentaryNoonRest, setSedentaryNoonRest] = useState({
    start: new Date(),
    end: new Date(),
    switch: "1",
  });
  const [sedentaryEveningRest, setSedentaryEveningRest] = useState({
    start: new Date(),
    end: new Date(),
    switch: "1",
  });
  const [sedentaryEnable, setSedentaryEnable] = useState(false);
  const [fallDetectionSwitch, setFallDetectionSwitch] = useState(false);
  // console.log("fallDetectionSwitch", fallDetectionSwitch)
  const [strangerCallSwitch, setStrangerCallSwitch] = useState(false);
  // console.log("strangerCallSwitch",strangerCallSwitch)
  const [devMessageSwitch, setDevMessageSwitch] = useState(false);
  const [flipTimeRange, setFlipTimeRange] = useState({
    start: (() => {
      const date = new Date();
      date.setHours(9, 0, 0, 0); // Default to 9:00 AM
      return date;
    })(),
    end: (() => {
      const date = new Date();
      date.setHours(17, 0, 0, 0); // Default to 5:00 PM
      return date;
    })(),
  });
  const [powerOnTime, setPowerOnTime] = useState(new Date());
  const [powerOffTime, setPowerOffTime] = useState(new Date());
  const [powerEnable, setPowerEnable] = useState(false);
  const [bloodPressureInterval, setBloodPressureInterval] = useState("");
  const [oxygenInterval, setOxygenInterval] = useState("");
  const [lowBatterySmsSwitch, setLowBatterySmsSwitch] = useState(false);
  //  console.log("lowBatterySmsSwitch",lowBatterySmsSwitch);
  const [sosSmsSwitch, setSosSmsSwitch] = useState(false);
  const [stepCountingSwitch, setStepCountingSwitch] = useState(false);
  const [detachAlertSwitch, setDetachAlertSwitch] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [timePickerConfig, setTimePickerConfig] = useState({
    type: "",
    index: 0,
    field: "",
  });
  const [showFrequencyPicker, setShowFrequencyPicker] = useState(false);
  const [frequencyPickerConfig, setFrequencyPickerConfig] = useState({
    index: 0,
  });
  const [modalVisible, setModalVisible] = useState(false);
  const [tempSelectedValue, setTempSelectedValue] = useState(
    fallSensitivity || "1"
  );
  const [reminderAlarmSwitch, setReminderAlarmSwitch] = useState(false);
  const [intervalModified, setIntervalModified] = useState(false);

  // new states for APIs Integration
  const [drinkSettingsLoaded, setDrinkSettingsLoaded] = useState(false);
  const [fallDetectionSettingsLoaded, setFallDetectionSettingsLoaded] =
    useState(false);
  const [sosSmsSettingsLoaded, setSosSmsSettingsLoaded] = useState(false);
  const [strangerCallSettingsLoaded, setStrangerCallSettingsLoaded] =
    useState(false);
  const [autoAnswerSettingsLoaded, setAutoAnswerSettingsLoaded] =
    useState(false);
  const [lowBatterySmsSettingsLoaded, setLowBatterySmsSettingsLoaded] =
    useState(false);
  const [detachAlertSettingsLoaded, setDetachAlertSettingsLoaded] =
    useState(false);
  const [stepCountingSettingsLoaded, setStepCountingSettingsLoaded] =
    useState(false);
  const [devMessageSettingsLoaded, setDevMessageSettingsLoaded] =
    useState(false);
  const [uploadIntervalSettingsLoaded, setUploadIntervalSettingsLoaded] =
    useState(false);
  const [heartRateIntervalSettingsLoaded, setHeartRateIntervalSettingsLoaded] =
    useState(false);
  const [
    temperatureFrequencySettingsLoaded,
    setTemperatureFrequencySettingsLoaded,
  ] = useState(false);
  const [
    bloodPressureFrequencySettingsLoaded,
    setBloodPressureFrequencySettingsLoaded,
  ] = useState(false);
  const [oxygenFrequencySettingsLoaded, setOxygenFrequencySettingsLoaded] =
    useState(false);
  const [sosNumberSettingsLoaded, setSosNumberSettingsLoaded] = useState(false);
  const [phoneBookSettingsLoaded, setPhoneBookSettingsLoaded] = useState(false);
  const [flipSettingsLoaded, setFlipSettingsLoaded] = useState(false);
  const [medicationAlarmSettingsLoaded, setMedicationAlarmSettingsLoaded] =
    useState(false);
  const [fallSensitivity, setFallSensitivity] = useState("");
  const [fallSensitivitySettingsLoaded, setFallSensitivitySettingsLoaded] =
    useState(false);
  const [sedentarySettingsLoaded, setSedentarySettingsLoaded] = useState(false);
  const [silentModeSettingsLoaded, setSilentModeSettingsLoaded] =
    useState(false);
  const [reminderAlarmSettingsLoaded, setReminderAlarmSettingsLoaded] =
    useState(false);
  const [sleepAlarmSettingsLoaded, setSleepAlarmSettingsLoaded] =
    useState(false);
  const [wakeupAlarmSettingsLoaded, setWakeupAlarmSettingsLoaded] =
    useState(false);
  const [centerNumberSettingsLoaded, setCenterNumberSettingsLoaded] =
    useState(false);
  const [powerSettingsLoaded, setPowerSettingsLoaded] = useState(false);

  // Close the function page and reset the "settings loaded" flags
  const closeDetail = useCallback(() => {
    setConfirmVisible(false);
    // Reset loaded states when modal closes
    setFallDetectionSettingsLoaded(false);
    setSosSmsSettingsLoaded(false);
    setStrangerCallSettingsLoaded(false);
    setAutoAnswerSettingsLoaded(false);
    setLowBatterySmsSettingsLoaded(false);
    setDetachAlertSettingsLoaded(false);
    setStepCountingSettingsLoaded(false);
    setDevMessageSettingsLoaded(false);
    setUploadIntervalSettingsLoaded(false);
    setHeartRateIntervalSettingsLoaded(false);
    setTemperatureFrequencySettingsLoaded(false);
    setBloodPressureFrequencySettingsLoaded(false);
    setOxygenFrequencySettingsLoaded(false);
    setSosNumberSettingsLoaded(false);
    setPhoneBookSettingsLoaded(false);
    setFlipSettingsLoaded(false);
    setMedicationAlarmSettingsLoaded(false);
    setFallSensitivitySettingsLoaded(false);
    setSedentarySettingsLoaded(false);
    setSilentModeSettingsLoaded(false);
    setCenterNumberSettingsLoaded(false);
    setPowerSettingsLoaded(false);
    // Add similar resets for other switches if needed
  }, []);

  // Hide the bottom tab bar while a function page is open
  useEffect(() => {
    navigation.setOptions({
      tabBarStyle: confirmVisible ? { display: "none" } : undefined,
    });
  }, [confirmVisible, navigation]);

  const handleCommandPress = (command) => {
    setSelectedCommand(command);
    setConfirmVisible(true);
    if (command.commandCode === "sleep_alarm") {
      setAlarms([
        { time: new Date(), switch: "1", frequency: "2", days: "0111110" },
      ]);
      setSleepAlarmSettingsLoaded(false);
    }
    if (command.commandCode === "wakeup_alarm") {
      setAlarms([
        { time: new Date(), switch: "1", frequency: "2", days: "0111110" },
      ]);
      setWakeupAlarmSettingsLoaded(false);
    }
    if (command.commandCode === "reminder") {
      setAlarms([{ time: new Date(), switch: "1", frequency: "2", days: "" }]);
      setReminderAlarmSettingsLoaded(false);
      setReminderAlarmSwitch(false);
    }
    if (command.commandCode === "fall_sensitivity") {
      setFallSensitivity("");
      setFallSensitivitySettingsLoaded(false);
    }
    if (command.commandCode === "central") {
      setCenterNumberSettingsLoaded(false);
    }
  };

  // Interval values (GPS upload, heart rate, temperature, blood pressure, oxygen) are kept in
  // whole seconds, exactly as the backend sends and expects them (10 s to 18 h).
  const asSeconds = (value) => {
    const num = parseInt(value, 10);
    return isNaN(num) || num < 0 ? "0" : String(num);
  };

  const isNavigating = useRef(false);
  const handleVideoChat = async () => {
    console.log("handleVideoChat started");
    try {
      console.log("isNavigating.current:", isNavigating.current);
      const navState = navigation.getState();
      console.log("Navigation state:", navState);
      const currentRouteName = navState?.routes[navState.index]?.name;
      console.log("Current route name:", currentRouteName);
      if (isNavigating.current || currentRouteName === "VideoCallScreen") {
        console.log("Navigation blocked");
        return;
      }
      console.log("Passed navigation guard");
      isNavigating.current = true;
      console.log("isNavigating set to true");

      console.log("Fetching user data");
      const userData = await Storage.getUserData();
      console.log("User data:", JSON.stringify(userData));

      if (!userData || !userData.devices || !userData.devices[0].device_id) {
        throw new Error("Invalid user data or device ID");
      }

      const deviceImei = String(userData.devices[0].device_id);
      if (!deviceImei) {
        throw new Error("Device IMEI is empty or invalid");
      }
      console.log("Device IMEI:", deviceImei);
      setDeviceImei(deviceImei);

      const params = {
        userID: deviceImei,
        userName: `User_${deviceImei}`,
        callID: `call_${deviceImei}_${Date.now()}`,
      };
      console.log("Navigation params:", params);

      if (!params.userID || !params.userName || !params.callID) {
        throw new Error("Invalid navigation params");
      }

      console.log("Navigating to VideoCallScreen");
      navigation.navigate("VideoCallScreen", params);
      console.log("Navigation call completed");
    } catch (error) {
      console.error("handleVideoChat error:", error.message, error.stack);
      Alert.alert(
        "Video Chat Error",
        `Failed to start video chat: ${error.message}`
      );
    } finally {
      console.log("Resetting isNavigating");
      setTimeout(() => {
        isNavigating.current = false;
        console.log("isNavigating reset to false");
      }, 1000);
    }
  };

  const menuItems = [
    // {
    //   icon: "video",
    //   type: "FontAwesome5",
    //   color: "#25D366",
    //   title: "Video chat",
    //   onClick: handleVideoChat,
    // },
    {
      icon: "phone-alert",
      type: "MaterialCommunityIcons",
      color: "#FF6B6B",
      title: t("functions.sosNumber"),
      apiFunc: setSosNumber,
      commandCode: "sos_number_config",
    },
    {
      icon: "admin-panel-settings",
      type: "MaterialIcons",
      color: "#4CAF50",
      title: t("functions.setAdminNumber"),
      apiFunc: setAdminNumber,
      commandCode: "central",
    },
    {
      icon: "refresh",
      type: "MaterialIcons",
      color: "#FF9800",
      title: t("functions.restart"),
      apiFunc: sendResetCommand,
      commandCode: "factory",
    },
    {
      icon: "fall-sensitivity-icon",
      type: "custom", // This won't be used either
      color: "#2196F3",
      title: t("functions.fallSensitivity"),
      apiFunc: setFallSensi,
      commandCode: "fall_sensitivity", // This is what we're checking for
    },
    {
      icon: "location",
      type: "Ionicons",
      color: "#2196F3",
      title: t("functions.realTimePosition"),
      apiFunc: sendLocationCommand,
      commandCode: "location",
    },
    {
      icon: "power-off",
      type: "FontAwesome5",
      color: "#F44336",
      title: t("functions.remotePowerOff"),
      apiFunc: sendPowerOffCommand,
      commandCode: "poweroff",
    },

    {
      icon: "cloud-upload",
      type: "MaterialIcons",
      color: "#2196F3",
      title: t("functions.uploadInterval"),
      apiFunc: setUploadInterval,
      commandCode: "upload_interval_config",
    },
    {
      icon: "contacts",
      type: "MaterialIcons",
      color: "#4CAF50",
      title: t("functions.setPhoneBook"),
      apiFunc: setPhoneBook,
      commandCode: "set_phone_book",
    },
    {
      icon: "school",
      type: "MaterialIcons",
      color: "#FF5722",
      title: t("functions.silentMode"),
      apiFunc: setSilentModeSchedule,
      commandCode: "silent_mode_schedule",
    },
    {
      icon: "phone-in-talk",
      type: "MaterialIcons",
      color: "#25D366",
      title: t("functions.autoAnswer"),
      apiFunc: setAutoAnswer,
      commandCode: "auto_answer_switch",
    },
    {
      icon: "heartbeat",
      type: "FontAwesome5",
      color: "#FFB300",
      title: t("functions.pulseRateInterval"),
      apiFunc: setHeartRateInterval,
      commandCode: "set_heart_rate_interval",
    },
    {
      icon: "devices",
      type: "MaterialIcons",
      color: "#2196F3",
      title: t("functions.findDevice"),
      apiFunc: sendFindDeviceCommand,
      commandCode: "find",
    },
    {
      icon: "moon",
      type: "Feather",
      color: "#673AB7",
      title: t("functions.flipDetection"),
      apiFunc: setFlipDetection,
      commandCode: "flip",
    },
    {
      icon: "thermometer",
      type: "FontAwesome5",
      color: "#4CAF50",
      title: t("functions.bodyWarmthInterval"),
      apiFunc: setTemperatureFrequency,
      commandCode: "set_temperature_frequency",
    },
    {
      icon: "alert-circle",
      type: "MaterialCommunityIcons",
      color: "#3F51B5",
      title: t("functions.fallDetection"),
      apiFunc: setFallDetection,
      commandCode: "fall_detection",
    },
    {
      icon: "phone-lock",
      type: "MaterialCommunityIcons",
      color: "#4CAF50",
      title: t("functions.strangerCallBlock"),
      apiFunc: setStrangerCall,
      commandCode: "stranger_call_switch",
    },
    {
      icon: "pill",
      type: "MaterialCommunityIcons",
      color: "#4CAF50",
      title: t("functions.medicationReminder"),
      apiFunc: setMedicationAlarm,
      commandCode: "medication_alarm",
    },
    {
      icon: "alarm",
      type: "MaterialIcons",
      color: "#FFC107",
      title: t("functions.wakeupAlarm"),
      apiFunc: setWakeupAlarm,
      commandCode: "wakeup_alarm",
    },
    {
      icon: "bed",
      type: "FontAwesome5",
      color: "#2196F3",
      title: t("functions.sleepReminder"),
      apiFunc: setSleepAlarm,
      commandCode: "sleep_alarm",
    },
    // {
    //   icon: "water",
    //   type: "MaterialIcons",
    //   color: "#03A9F4",
    //   title: "Drink reminder",
    //   apiFunc: setDrinkRemindAlarm,
    //   commandCode: "drink_remind_alarm",
    // },
    {
      icon: "chair-rolling",
      type: "MaterialCommunityIcons",
      color: "#3F51B5",
      title: t("functions.sedentaryReminder"),
      apiFunc: setSedentaryAlarm,
      commandCode: "sedentary_alarm",
    },
    {
      icon: "message-processing",
      type: "MaterialCommunityIcons",
      color: "#2196F3",
      title: t("functions.smsEnable"),
      apiFunc: setDevMessage,
      commandCode: "dev_message_switch",
    },
    {
      icon: "battery-low",
      type: "MaterialCommunityIcons",
      color: "#FF9800",
      title: t("functions.lowBatterySms"),
      apiFunc: setLowBatterySmsConfig,
      commandCode: "lowbat_sms_config",
    },
    {
      icon: "message-alert",
      type: "MaterialCommunityIcons",
      color: "#F44336",
      title: t("functions.sosSms"),
      apiFunc: setSosSmsAlertSwitch,
      commandCode: "sos_sms_alert_switch",
    },
    {
      icon: "walk",
      type: "MaterialCommunityIcons",
      color: "#4CAF50",
      title: t("functions.stepCounting"),
      apiFunc: setStepCounting,
      commandCode: "step_counting_switch",
    },
    {
      icon: "alert-decagram",
      type: "MaterialCommunityIcons",
      color: "#E91E63",
      title: t("functions.detachAlert"),
      apiFunc: setDetachAlert,
      commandCode: "detach_alert_switch",
    },
    {
      icon: "power",
      type: "MaterialIcons",
      color: "#2196F3",
      title: t("functions.powerSchedule"),
      apiFunc: setPowerConfig,
      commandCode: "power",
    },
    // {
    //   icon: "alarm-plus",
    //   type: "MaterialCommunityIcons",
    //   color: "#FFC107",
    //   title: "Reminder alarm",
    //   apiFunc: setReminderAlarm,
    //   commandCode: "reminder",
    // },
    {
      icon: "blood-bag",
      type: "MaterialCommunityIcons",
      color: "#F44336",
      title: t("functions.energyBalanceInterval"),
      apiFunc: setBloodPressureFrequency,
      commandCode: "set_blood_pressure_frequency",
    },
    {
      icon: "lungs",
      type: "MaterialCommunityIcons",
      color: "#00BCD4",
      title: t("functions.airLevelInterval"),
      apiFunc: setOxygenFrequency,
      commandCode: "set_oxygen_frequency",
    },

  ];

  const renderIcon = (item, size = 18, colorOverride) => {
    const color = colorOverride || item.color;
    if (item.commandCode === "fall_sensitivity") {
      return (
        <Image
          source={require("../../assets/FunctionsTabImages/2.png")}
          resizeMode="contain"
          style={{ width: size + 4, height: size + 4, tintColor: color }}
        />
      );
    }

    switch (item.type) {
      case "MaterialCommunityIcons":
        return (
          <MaterialCommunityIcons
            name={item.icon}
            size={size}
            color={color}
          />
        );
      case "MaterialIcons":
        return <MaterialIcons name={item.icon} size={size} color={color} />;
      case "Ionicons":
        return <Ionicons name={item.icon} size={size} color={color} />;
      case "FontAwesome5":
        return <FontAwesome5 name={item.icon} size={size} color={color} />;
      case "Feather":
        return <Feather name={item.icon} size={size} color={color} />;
      default:
        return null;
    }
  };

  const parseTimeString = (timeStr) => {
    const [hours, minutes] = timeStr.split(":").map(Number);
    const time = new Date();
    time.setHours(hours, minutes, 0, 0);
    return time;
  };

  const formatTime = (date) => {
    if (!date || isNaN(date.getTime())) {
      return "00:00"; 
    }
    const hours = date.getHours().toString().padStart(2, "0");
    const minutes = date.getMinutes().toString().padStart(2, "0");
    return `${hours}:${minutes}`;
  };

  const handleTimeChange = (event, selectedTime) => {
    if (selectedTime) {
      const { type, index, field } = timePickerConfig;
  
      if (type === "alarms") {
        const newAlarms = [...alarms];
        newAlarms[index].time = selectedTime;
        setAlarms(newAlarms);
      } else if (type === "silentSchedules") {
        const newSchedules = [...silentSchedules];
        if (field === "startTime") {
          newSchedules[index].startTime = selectedTime;
        } else if (field === "endTime") {
          newSchedules[index].endTime = selectedTime;
        }
        setSilentSchedules(newSchedules);
      } else if (type === "flip") {
        setFlipTimeRange((prev) => ({ ...prev, [field]: selectedTime }));
      } else if (type === "power") {
        if (field === "on") setPowerOnTime(selectedTime);
        else setPowerOffTime(selectedTime);
      } else if (type === "sedentaryNoonRest") {
        setSedentaryNoonRest((prev) => ({ ...prev, [field]: selectedTime }));
      } else if (type === "sedentaryEveningRest") {
        setSedentaryEveningRest((prev) => ({ ...prev, [field]: selectedTime }));
      }
    }
  
    // Always hide the picker after selection or dismissal
    if (Platform.OS === "android") {
      setShowTimePicker(false);
    }
  };

const handleFrequencyChange = (event, selectedValue) => {
  if (selectedValue !== undefined) {
    const { index } = frequencyPickerConfig;
    const newSchedules = [...silentSchedules];
    newSchedules[index].frequency = selectedValue.toString();
    setSilentSchedules(newSchedules);
  }

  // Always hide the picker after selection or dismissal
  setShowFrequencyPicker(false);
};

  const getCommandPayload = (command, newValue) => {
    console.log(
      "getCommandPayload called with command:",
      command?.commandCode,
      "newValue:",
      newValue
    );
    const basePayload = { device_id: deviceImei };
    switch (command?.commandCode) {
      case "auto_answer_switch":
        console.log(
          `Payload for auto_answer_switch: enable=${newValue ? "1" : "0"}`
        );
        return { ...basePayload, enable: newValue ? "1" : "0" };
      case "fall_sensitivity":
        console.log(
          `Payload for fall_sensitivity: sensitivity=${fallSensitivity}`
        );
        return {
          device_id: deviceImei,
          fall_sens_level: parseInt(fallSensitivity) || 1, // Ensure it's a number
        };
      case "fall_detection":
        console.log(
          `Payload for fall_detection: enable=${newValue ? "1" : "0"}`
        );
        return { ...basePayload, enable: newValue ? "1" : "0" };
      case "stranger_call_switch":
        console.log(
          `Payload for stranger_call_switch: enable=${newValue ? "1" : "0"}`
        );
        return { ...basePayload, enable: newValue ? "1" : "0" };
      case "dev_message_switch":
        console.log(
          `Payload for dev_message_switch: enable=${newValue ? "1" : "0"}`
        );
        return { ...basePayload, enable: newValue ? "1" : "0" };
      case "detach_alert_switch":
        console.log(
          `Payload for detach_alert_switch: enable=${newValue ? "1" : "0"}`
        );
        return { ...basePayload, enable: newValue ? "1" : "0" };
      case "lowbat_sms_config":
        console.log(
          `Payload for lowbat_sms_config: enable=${newValue ? "1" : "0"}`
        );
        return { ...basePayload, enable: newValue ? "1" : "0" };
      case "sos_sms_alert_switch":
        console.log(
          `Payload for sos_sms_alert_switch: enable=${newValue ? "1" : "0"}`
        );
        return { ...basePayload, enable: newValue ? "1" : "0" };
      case "step_counting_switch":
        console.log(
          `Payload for step_counting_switch: enable=${newValue ? "1" : "0"}`
        );
        return { ...basePayload, enable: newValue ? "1" : "0" };
      case "drink_remind_alarm":
        console.log(
          `Payload for drink_remind_alarm: interval=${drinkInterval}, enable=${
            newValue ? "1" : "0"
          }`
        );
        return {
          ...basePayload,
          interval: parseInt(drinkInterval) || 0,
          enable: newValue ? "1" : "0",
        };
      case "sedentary_alarm":
        console.log(
          `Payload for sedentary_alarm: enable=${newValue ? "1" : "0"}`
        );
        return {
          device_id: deviceImei,
          interval: sedentaryInterval || "0",
          enable: newValue ? "1" : "0",
          noonRest: sedentaryNoonRest,
          eveningRest: sedentaryEveningRest,
        };
      case "power":
        console.log(`Payload for power: enable=${newValue ? "1" : "0"}`);
        return {
          ...basePayload,
          enable: newValue ? "1" : "0",
          on_time: formatTime(powerOnTime),
          off_time: formatTime(powerOffTime),
        };
      // Non-switch commands remain unchanged
      case "sos_number_config":
        const validNumbers = sosNumbers
          .map((num) => num.trim())
          .filter((num) => num && /^\+?\d{10,15}$/.test(num));
        const sosPayload = { ...basePayload };
        validNumbers.forEach((num, index) => {
          const formattedNum = num.startsWith("+") ? num : `+${num}`;
          sosPayload[`PhoneNumber${index + 1}`] = formattedNum;
        });
        return sosPayload;
      case "central":
        return { ...basePayload, phone: centerNumber };
      case "factory":
      case "location":
      case "poweroff":
      case "find":
      // case "version":
      //   return basePayload;
      case "wakeup_alarm":
      case "sleep_alarm":
        const sleepAlarmPayload = { ...basePayload };
        alarms.slice(0, 2).forEach((alarm, index) => {
          // For sleep/wakeup alarm: time-switch-days (format: "HH:mm-1-1010101")
          sleepAlarmPayload[`alarm${index + 1}`] = `${formatTime(alarm.time)}-${
            alarm.switch || "1"
          }-${alarm.days || "0111110"}`; // Include days parameter
        });
        return sleepAlarmPayload;
      case "reminder":
        const alarmPayload = { ...basePayload };
        alarms.slice(0, 3).forEach((alarm, index) => {
          alarmPayload[`alarm${index + 1}`] = `${formatTime(alarm.time)}-${
            index === 0
              ? reminderAlarmSwitch
                ? "1"
                : "0"
              : alarm.switch || "1"
          }-${alarm.frequency}`;
        });
        return alarmPayload;
      case "medication_alarm":
        const medPayload = { ...basePayload };
        // Take up to 3 alarms
        alarms.slice(0, 3).forEach((alarm, index) => {
          medPayload[`time${index + 1}`] = formatTime(alarm.time);
        });
        return medPayload;
        case "silent_mode_schedule":
  // Build times object for up to 3 schedules
  const times = {};
  silentSchedules.slice(0, 3).forEach((schedule, idx) => {
    times[`time${idx + 1}`] = `${formatTime(schedule.startTime)}-${formatTime(schedule.endTime)}-${schedule.switch}-${schedule.days}`;
  });
  return {
    device_id: deviceImei,
    ...times,
  };
      case "upload_interval_config":
        return {
          ...basePayload,
          interval: asSeconds(gpsInterval),
        };
      case "set_heart_rate_interval":
        return {
          ...basePayload,
          interval: asSeconds(hrInterval),
        };
      case "set_temperature_frequency":
        return {
          ...basePayload,
          interval: asSeconds(tempInterval),
        };
      case "set_blood_pressure_frequency":
        return {
          ...basePayload,
          interval: asSeconds(bloodPressureInterval),
        };
      case "set_oxygen_frequency":
        return {
          ...basePayload,
          interval: asSeconds(oxygenInterval),
        };
      case "flip":
        return {
          ...basePayload,
          timeRange: `${formatTime(flipTimeRange.start)}-${formatTime(
            flipTimeRange.end
          )}`,
        };
      case "set_phone_book":
        const validPhoneNumbers = phoneNumbers.filter(
          (entry) => entry.name.trim() && entry.phone.trim()
        );

        const phoneList = validPhoneNumbers.map((entry, index) => ({
          name: entry.name.trim(),
          phone: entry.phone.startsWith("+")
            ? entry.phone.trim()
            : `+${entry.phone.trim()}`,
        }));
        return { ...basePayload, phone_list: phoneList };
      default:
        console.warn("No payload defined for command:", command?.commandCode);
        return basePayload;
    }
  };

  const renderCommandInputs = () => {
    const inputStyle = [styles.input];

    switch (selectedCommand?.commandCode) {
      case "sos_number_config":
        // Fetch SOS numbers when modal opens for the first time
        if (!sosNumberSettingsLoaded) {
          (async () => {
            try {
              const settings = await getSosNumberConfigState(deviceImei);
              console.log("Fetched SOS number settings:", settings);

              const numbers = [];
              if (Array.isArray(settings?.sos_phone_list)) {
                numbers.push(...settings.sos_phone_list);
              }

              while (numbers.length < 2) {
                numbers.push("");
              }

              setSosNumbers(numbers);
            } catch (error) {
              console.error("Error fetching SOS number settings:", error);
              setSosNumbers(["", ""]);
            } finally {
              setSosNumberSettingsLoaded(true);
            }
          })();
        }

        const hasValidNumber = sosNumbers.some(
          (num) => num.trim() && /^\+?\d{10,15}$/.test(num.trim())
        );

        return (
          <View style={styles.inputContainer}>
            <KeyboardAvoidingView enabled={false}>
              <ScrollView
                style={styles.sosNumbersScrollView}
                contentContainerStyle={styles.sosNumbersScrollContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
              >
                {sosNumbers.map((number, index) => (
                  <View key={index} style={styles.sosNumberRow}>
                    <TextInput
                      style={[styles.input, styles.fixedSizeInput, { textAlign: isRTL ? "right" : "left" }]}
                      placeholder={t('phonebook.phonePlaceholder')}
                      value={number}
                      onChangeText={(text) => {
                        const newNumbers = [...sosNumbers];
                        newNumbers[index] = text;
                        setSosNumbers(newNumbers);
                      }}
                      keyboardType="phone-pad"
                      returnKeyType="done"
                      blurOnSubmit={true}
                      onSubmitEditing={() => {
                        // Close keyboard when done is pressed
                        Keyboard.dismiss();
                      }}
                    />

                    <View style={styles.sosNumberButtons}>
                      {sosNumbers.length < 3 &&
                        index === sosNumbers.length - 1 && (
                          <TouchableOpacity
                            style={styles.addButton}
                            onPress={() => {
                              if (sosNumbers.length < 3) {
                                const updatedNumbers = [...sosNumbers, ""];
                                setSosNumbers(updatedNumbers);
                              }
                            }}
                          >
                            <MaterialIcons
                              name="add"
                              size={24}
                              color={UI.care}
                            />
                          </TouchableOpacity>
                        )}
                      {/* Allow removing any input except the first one (index > 0) */}
                      {sosNumbers.length > 1 && (
                        <TouchableOpacity
                          style={styles.removeButton}
                          onPress={() => {
                            const updatedNumbers = sosNumbers.filter(
                              (_, i) => i !== index
                            );
                            setSosNumbers(updatedNumbers);
                          }}
                        >
                          <MaterialIcons
                            name="remove"
                            size={24}
                            color={UI.danger}
                          />
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))}
                <Text style={styles.helpText}>
                  {t("functions.phoneFormatInstruction")}
                </Text>
              </ScrollView>
            </KeyboardAvoidingView>

          </View>
        );

      case "central":
        // Always fetch when modal opens (controlled by centerNumberSettingsLoaded)
        if (!centerNumberSettingsLoaded) {
          (async () => {
            try {
              const settings = await getCentralState(deviceImei);
              console.log("Fetched central/admin number settings:", settings);

              let adminNumber = "";
              if (settings?.central_phone) {
                adminNumber = settings.central_phone;
              } else if (settings?.central?.phone) {
                adminNumber = settings.central.phone;
              } else if (settings?.phone) {
                adminNumber = settings.phone;
              } else if (typeof settings === "string") {
                adminNumber = settings;
              }
              setCenterNumber(adminNumber || "");
            } catch (error) {
              console.error("Error fetching admin number:", error);
              setCenterNumber("");
            } finally {
              setCenterNumberSettingsLoaded(true);
            }
          })();
        }

        return (
          <View style={styles.inputContainer}>
            <TextInput
              style={[styles.input, styles.fixedSizeInput, { textAlign: isRTL ? "right" : "left" }]}
              placeholder={t('phonebook.phoneNumberPlaceholder')}
              value={centerNumber}
              onChangeText={(text) => {
                setCenterNumber(text);
              }}
              keyboardType="phone-pad"
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
            />
          </View>
        );

      case "custom_alarm":
      case "wakeup_alarm":
      case "sleep_alarm":
      case "reminder":
        // Fetch for sleep_alarm
        if (
          selectedCommand?.commandCode === "sleep_alarm" &&
          !sleepAlarmSettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getSleepAlarmState(deviceImei);
              console.log("Fetched sleep alarm settings:", settings);
              let alarmTimes = [];
              if (
                settings?.sleep_alarm &&
                Array.isArray(settings.sleep_alarm)
              ) {
                alarmTimes = settings.sleep_alarm.map((alarm) => {
                  const [hours, minutes] = (alarm.time || "00:00")
                    .split(":")
                    .map(Number);
                  const time = new Date();
                  time.setHours(hours, minutes, 0, 0);
                  return {
                    time,
                    switch: alarm.enable || "1",
                    frequency: alarm.format || "2",
                    days: alarm.days || "0111110",
                  };
                });
              }
              if (alarmTimes.length === 0) {
                alarmTimes.push({
                  time: new Date(),
                  switch: "1",
                  frequency: "2",
                  days: "0111110",
                });
              }
              setAlarms(alarmTimes.slice(0, 2));
            } catch (error) {
              setAlarms([
                {
                  time: new Date(),
                  switch: "1",
                  frequency: "2",
                  days: "0111110",
                },
              ]);
            } finally {
              setSleepAlarmSettingsLoaded(true);
            }
          })();
        }

        // Fetch for reminder_alarm
        if (
          selectedCommand?.commandCode === "reminder" &&
          !reminderAlarmSettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getReminderState(deviceImei);
              console.log("Fetched reminder alarm settings:", settings);
              let alarmTimes = [];
              if (
                settings?.reminder_alarm &&
                Array.isArray(settings.reminder_alarm)
              ) {
                alarmTimes = settings.reminder_alarm.map((alarm) => {
                  const [hours, minutes] = (alarm.time || "00:00")
                    .split(":")
                    .map(Number);
                  const time = new Date();
                  time.setHours(hours, minutes, 0, 0);
                  return {
                    time,
                    switch: alarm.enable || "1",
                    frequency: alarm.format || "2",
                    days: alarm.days || "",
                  };
                });
              }
              if (alarmTimes.length === 0) {
                alarmTimes.push({
                  time: new Date(),
                  switch: "1",
                  frequency: "2",
                  days: "",
                });
              }
              setAlarms(alarmTimes.slice(0, 3));
              setReminderAlarmSwitch(alarmTimes[0]?.switch === "1");
            } catch (error) {
              setAlarms([
                { time: new Date(), switch: "1", frequency: "2", days: "" },
              ]);
            } finally {
              setReminderAlarmSettingsLoaded(true);
            }
          })();
        }

        if (
          selectedCommand?.commandCode === "wakeup_alarm" &&
          !wakeupAlarmSettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getWakeupAlarmState(deviceImei);
              console.log("Fetched wakeup alarm settings:", settings);
              let alarmTimes = [];
              if (
                settings?.wakeup_alarm &&
                Array.isArray(settings.wakeup_alarm)
              ) {
                alarmTimes = settings.wakeup_alarm.map((alarm) => {
                  const [hours, minutes] = (alarm.time || "00:00")
                    .split(":")
                    .map(Number);
                  const time = new Date();
                  time.setHours(hours, minutes, 0, 0);
                  return {
                    time,
                    switch: alarm.enable || "1",
                    frequency: alarm.format || "2",
                    days: alarm.days || "0111110",
                  };
                });
              }
              if (alarmTimes.length === 0) {
                alarmTimes.push({
                  time: new Date(),
                  switch: "1",
                  frequency: "2",
                  days: "0111110",
                });
              }
              setAlarms(alarmTimes.slice(0, 2));
            } catch (error) {
              setAlarms([
                {
                  time: new Date(),
                  switch: "1",
                  frequency: "2",
                  days: "0111110",
                },
              ]);
            } finally {
              setWakeupAlarmSettingsLoaded(true);
            }
          })();
        }

        return (
          <View style={styles.inputContainer}>
            <ScrollView
              style={styles.alarmsScrollView}
              contentContainerStyle={styles.alarmsScrollContent}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled={true}
            >
              {alarms.map((alarm, index) => {
                const showAddButton =
                  (selectedCommand?.commandCode === "reminder" &&
                    index === alarms.length - 1 &&
                    alarms.length < 3) ||
                  ((selectedCommand?.commandCode === "sleep_alarm" ||
                    selectedCommand?.commandCode === "wakeup_alarm" ||
                    selectedCommand?.commandCode === "custom_alarm") &&
                    index === alarms.length - 1 &&
                    alarms.length < 2);

                const showRemoveButton = alarms.length > 1;

                return (
                  <View key={index} style={styles.alarmContainer}>
                    {/* Time and Enable Row */}
                    <View
                      style={[styles.alarmRow, { gap: 15, marginBottom: 10 }]}
                    >
                      <TouchableOpacity
                        style={[
                          inputStyle,
                          styles.timeButton,
                          { flex: 0, width: "40%" },
                        ]}
                        onPress={() => {
                          setTimePickerConfig({
                            type: "alarms",
                            index,
                            field: "time",
                          });
                          setShowTimePicker(true);
                        }}
                      >
                        <Text style={styles.timeText}>
                          {formatTime(alarm.time) || t("functions.selectTime")}
                        </Text>
                      </TouchableOpacity>

                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          flex: 1,
                        }}
                      >
                        <Text style={[styles.switchLabel, { marginEnd: 15 }]}>
                          {t("common.enable")}
                        </Text>
                        <Switch
                          value={alarm.switch === "1"}
                          onValueChange={(newValue) => {
                            const newAlarms = [...alarms];
                            newAlarms[index].switch = newValue ? "1" : "0";
                            setAlarms(newAlarms);
                          }}
                          trackColor={{
                            false: UI.line,
                            true: UI.care,
                          }}
                          thumbColor={"#FFFFFF"}
                        />
                      </View>
                    </View>

                    {/* Days Selection - for sleep_alarm AND wakeup_alarm */}
                    {(selectedCommand?.commandCode === "sleep_alarm" ||
                      selectedCommand?.commandCode === "wakeup_alarm") && (
                      <View style={[styles.alarmRow, { marginVertical: 0 }]}>
                        <View style={{ marginStart: 5 }}>
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: "bold",
                              marginBottom: 7,
                              color: UI.inkSoft,
                              alignSelf: isRTL ? "right" : "left",
                              lineHeight: Platform.OS === 'ios' ? 20 : 18,
                              includeFontPadding: false,
                              paddingTop: Platform.OS === 'ios' ? 1 : 0,
                            }}
                          >
                            {t("functions.days")}
                          </Text>
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              marginBottom: 15,
                            }}
                          >
                            {[
                              "Mon",
                              "Tue",
                              "Wed",
                              "Thu",
                              "Fri",
                              "Sat",
                              "Sun",
                            ].map((day, dayIdx) => {
                              const isSelected =
                                alarm.days && alarm.days[dayIdx] === "1";
                              return (
                                <TouchableOpacity
                                  key={day}
                                  style={[styles.dayChip, isSelected && styles.dayChipActive]}
                                  onPress={() => {
                                    const newAlarms = [...alarms];
                                    let daysArr = alarm.days
                                      ? alarm.days.split("")
                                      : ["0", "0", "0", "0", "0", "0", "0"];
                                    daysArr[dayIdx] = isSelected ? "0" : "1";
                                    newAlarms[index].days = daysArr.join("");
                                    setAlarms(newAlarms);
                                  }}
                                >
                                  <Text
                                    style={[styles.dayChipText, isSelected && styles.dayChipTextActive]}
                                  >
                                    {day[0]}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </View>
                      </View>
                    )}

                    {/* Frequency input for NON-sleep and NON-wakeup alarms */}
                    {selectedCommand?.commandCode !== "sleep_alarm" &&
                      selectedCommand?.commandCode !== "wakeup_alarm" && (
                        <View style={[styles.alarmRow, { gap: 15 }]}>
                          <TextInput
                            style={[
                              inputStyle,
                              styles.smallInput,
                              { marginHorizontal: 0, width: "40%", textAlign: isRTL ? "right" : "left" },
                            ]}
                            placeholder={t("functions.frequency")}
                            value={alarm.frequency}
                            onChangeText={(text) => {
                              const newAlarms = [...alarms];
                              newAlarms[index].frequency = text;
                              setAlarms(newAlarms);
                            }}
                            returnKeyType="done"
                            onSubmitEditing={Keyboard.dismiss}
                          />
                        </View>
                      )}

                    {/* Add/Remove Buttons */}
                    <View
                      style={[
                        styles.alarmRow,
                        { justifyContent: "flex-start", marginTop: 10 },
                      ]}
                    >
                      {showAddButton && (
                        <TouchableOpacity
                          style={[styles.addButton, { marginEnd: 10 }]}
                          onPress={() => {
                            const max =
                              selectedCommand?.commandCode === "reminder"
                                ? 3
                                : 2;
                            if (alarms.length < max) {
                              setAlarms([
                                ...alarms,
                                {
                                  time: new Date(),
                                  switch: "1",
                                  frequency: "2",
                                  days: "0111110",
                                },
                              ]);
                            }
                          }}
                        >
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 5,
                            }}
                          >
                            <Text style={styles.switchLabel}>{t("functions.add")}</Text>
                            <MaterialIcons
                              name="add"
                              size={24}
                              color={UI.care}
                            />
                          </View>
                        </TouchableOpacity>
                      )}

                      {showRemoveButton && (
                        <TouchableOpacity
                          style={styles.removeButton}
                          onPress={() => {
                            setAlarms(alarms.filter((_, i) => i !== index));
                          }}
                        >
                          <MaterialIcons
                            name="remove"
                            size={24}
                            color={UI.danger}
                          />
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })}
            </ScrollView>
            <Text style={[styles.helpText, { alignSelf: isRTL ? "right" : "left" }]}>
              {selectedCommand?.commandCode === "sleep_alarm" ||
              selectedCommand?.commandCode === "wakeup_alarm"
                ? t("functions.wakeUpInstruction")
                : t("functions.alarmHelp", {
                    max: selectedCommand?.commandCode === "reminder" ? 3 : 2,
                  })}
            </Text>
          </View>
        );

      case "medication_alarm":
        // Fetch medication alarm settings when modal opens for the first time
        if (!medicationAlarmSettingsLoaded) {
          (async () => {
            try {
              const settings = await getMedicationAlarmState(deviceImei);
              console.log("Fetched medication alarm settings:", settings);

              let alarmTimes = [];
              // Handle the response format {"medication_alarm": ["16:30"]}
              if (
                settings?.medication_alarm &&
                Array.isArray(settings.medication_alarm)
              ) {
                alarmTimes = settings.medication_alarm.map((timeStr) => {
                  if (timeStr) {
                    const [hours, minutes] = timeStr.split(":").map(Number);
                    const time = new Date();
                    time.setHours(hours, minutes, 0, 0);
                    return { time, switch: "1", frequency: "2" };
                  }
                  return { time: new Date(), switch: "1", frequency: "2" };
                });
              }

              // Ensure at least one alarm if none exist
              if (alarmTimes.length === 0) {
                alarmTimes.push({
                  time: new Date(),
                  switch: "1",
                  frequency: "2",
                });
              }

              setAlarms(alarmTimes);
            } catch (error) {
              console.error("Error fetching medication alarm settings:", error);
              setAlarms([{ time: new Date(), switch: "1", frequency: "2" }]);
            } finally {
              setMedicationAlarmSettingsLoaded(true);
            }
          })();
        }

        return (
          <View style={styles.inputContainer}>
            {alarms.map((alarm, index) => (
              <View key={index} style={[styles.alarmRow, { marginBottom: 15 }]}>
                <TouchableOpacity
                  style={[
                    inputStyle,
                    styles.timeButton,
                    { flex: 1, marginEnd: 10 },
                  ]}
                  onPress={() => {
                    setTimePickerConfig({
                      type: "alarms",
                      index,
                      field: "time",
                    });
                    setShowTimePicker(true);
                  }}
                >
                  <Text style={styles.timeText}>
                    {formatTime(alarm.time) || t("functions.selectTime")}
                  </Text>
                </TouchableOpacity>

                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  {alarms.length > 1 && (
                    <TouchableOpacity
                      style={[styles.removeButton, { marginEnd: 10 }]}
                      onPress={() => {
                        setAlarms(alarms.filter((_, i) => i !== index));
                      }}
                    >
                      <MaterialIcons
                        name="remove"
                        size={24}
                        color={UI.danger}
                      />
                    </TouchableOpacity>
                  )}

                  {index === alarms.length - 1 && alarms.length < 3 && (
                    <TouchableOpacity
                      style={styles.addButton}
                      onPress={() => {
                        setAlarms([
                          ...alarms,
                          { time: new Date(), switch: "1", frequency: "2" },
                        ]);
                      }}
                    >
                      <MaterialIcons
                        name="add"
                        size={24}
                        color={UI.care}
                      />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ))}
            <Text style={[styles.helpText, { alignSelf: isRTL ? "right" : "left" }]}>
              {t("functions.medicationReminderInstruction")}
            </Text>
          </View>
        );
      case "flip":
        // Fetch flip detection settings when modal opens for the first time
        if (!flipSettingsLoaded) {
          (async () => {
            try {
              const settings = await getFlipState(deviceImei);

              // Parse existing time range from API response
              // New format: { "flip_time": [{ "time_start": "21:00", "time_end": "00:00" }] }
              if (settings?.TimeRange) {
                const [startTimeStr, endTimeStr] = settings.TimeRange.split("-");

                if (startTimeStr && endTimeStr) {
                  const [startHours, startMinutes] = startTimeStr
                    .split(":")
                    .map(Number);
                  const [endHours, endMinutes] = endTimeStr
                    .split(":")
                    .map(Number);

                  const newStartTime = new Date();
                  newStartTime.setHours(startHours, startMinutes, 0, 0);

                  const newEndTime = new Date();
                  newEndTime.setHours(endHours, endMinutes, 0, 0);

                  setFlipTimeRange({
                    start: newStartTime,
                    end: newEndTime,
                  });
                }
              }
            } catch (error) {
              console.error("Error fetching flip detection settings:", error);
              // Keep default values if fetch fails
              const defaultStart = new Date();
              defaultStart.setHours(9, 0, 0, 0); // Default to 9:00 AM
              const defaultEnd = new Date();
              defaultEnd.setHours(17, 0, 0, 0); // Default to 5:00 PM
              setFlipTimeRange({
                start: defaultStart,
                end: defaultEnd,
              });
            } finally {
              setFlipSettingsLoaded(true);
            }
          })();
        }

        return (
          <View style={styles.inputContainer}>
            <View style={styles.alarmRow}>
              <Text style={[styles.label, { textAlign: isRTL ? "right" : "left" }]}>{t("functions.startTime")}</Text>
              <TouchableOpacity
                style={[styles.input, styles.timeButton]}
                onPress={() => {
                  setTimePickerConfig({
                    type: "flip",
                    field: "start",
                  });
                  setShowTimePicker(true);
                }}
              >
                <Text style={styles.timeText}>
                  {formatTime(flipTimeRange.start) || "Select Start Time"}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.alarmRow}>
              <Text style={[styles.label, { textAlign: isRTL ? "right" : "left" }]}>{t("functions.endTime")}</Text>
              <TouchableOpacity
                style={[styles.input, styles.timeButton]}
                onPress={() => {
                  setTimePickerConfig({
                    type: "flip",
                    field: "end",
                  });
                  setShowTimePicker(true);
                }}
              >
                <Text style={styles.timeText}>
                  {formatTime(flipTimeRange.end) || "Select End Time"}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.helpText, { alignSelf: isRTL ? "right" : "left" }]}>
                  {t("functions.flipDetectionInstruction")}
            </Text>
          </View>
        );
      case "upload_interval_config":
      case "set_heart_rate_interval":
      case "set_temperature_frequency":
      case "set_blood_pressure_frequency":
      case "set_oxygen_frequency":
        // Special handling for upload interval config
        if (
          selectedCommand.commandCode === "upload_interval_config" &&
          !uploadIntervalSettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getUploadIntervalConfigState(deviceImei);
              console.log("Fetched upload interval settings:", settings);
              const intervalValue =
                settings?.upload_interval_config?.interval ||
                settings?.upload_interval ||
                "0";
              // Interval comes from the backend in seconds
              setGpsInterval(asSeconds(intervalValue));
            } catch (error) {
              console.error("Error fetching upload interval settings:", error);
              setGpsInterval("0");
            } finally {
              setUploadIntervalSettingsLoaded(true);
            }
          })();
        }

        // Special handling for heart_rate_interval
        if (
          selectedCommand.commandCode === "set_heart_rate_interval" &&
          !heartRateIntervalSettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getHeartRateIntervalState(deviceImei);
              console.log("Fetched heart rate interval settings:", settings);
              const intervalValue =
                settings?.heart_rate_interval?.interval ||
                settings?.heart_rate_interval ||
                "0";
              // Interval comes from the backend in seconds
              setHrInterval(asSeconds(intervalValue));
            } catch (error) {
              console.error(
                "Error fetching heart rate interval settings:",
                error
              );
              setHrInterval("0");
            } finally {
              setHeartRateIntervalSettingsLoaded(true);
            }
          })();
        }

        // Special handling for temperature frequency
        if (
          selectedCommand.commandCode === "set_temperature_frequency" &&
          !temperatureFrequencySettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getTemperatureFrequencyState(deviceImei);
              console.log("Fetched temperature frequency settings:", settings);
              const intervalValue =
                settings?.temperature_frequency?.interval ||
                settings?.temperature_frequency_interval ||
                "0";
              // Interval comes from the backend in seconds
              setTempInterval(asSeconds(intervalValue));
            } catch (error) {
              console.error(
                "Error fetching temperature frequency settings:",
                error
              );
              setTempInterval("0");
            } finally {
              setTemperatureFrequencySettingsLoaded(true);
            }
          })();
        }

        // Special handling for blood pressure frequency
        if (
          selectedCommand.commandCode === "set_blood_pressure_frequency" &&
          !bloodPressureFrequencySettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getBloodPressureFrequencyState(deviceImei);
              console.log(
                "Fetched blood pressure frequency settings:",
                settings
              );
              const intervalValue =
                settings?.blood_pressure_frequency?.interval ||
                settings?.blood_pressure_frequency_interval ||
                "0";
              // Interval comes from the backend in seconds
              setBloodPressureInterval(asSeconds(intervalValue));
            } catch (error) {
              console.error(
                "Error fetching blood pressure frequency settings:",
                error
              );
              setBloodPressureInterval("0");
            } finally {
              setBloodPressureFrequencySettingsLoaded(true);
            }
          })();
        }

        // Special handling for oxygen frequency
        if (
          selectedCommand.commandCode === "set_oxygen_frequency" &&
          !oxygenFrequencySettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getOxygenFrequencyState(deviceImei);
              console.log("Fetched oxygen frequency settings:", settings);
              const intervalValue =
                settings?.oxygen_frequency?.interval ||
                settings?.oxygen_frequency_interval ||
                "0";
              // Interval comes from the backend in seconds
              setOxygenInterval(asSeconds(intervalValue));
            } catch (error) {
              console.error("Error fetching oxygen frequency settings:", error);
              setOxygenInterval("0");
            } finally {
              setOxygenFrequencySettingsLoaded(true);
            }
          })();
        }

        return (
          <View style={styles.inputContainer}>
            <IntervalPicker
              t={t}
              isRTL={isRTL}
              value={
                selectedCommand.commandCode === "upload_interval_config"
                  ? gpsInterval
                  : selectedCommand.commandCode === "set_heart_rate_interval"
                  ? hrInterval
                  : selectedCommand.commandCode === "set_temperature_frequency"
                  ? tempInterval
                  : selectedCommand.commandCode ===
                    "set_blood_pressure_frequency"
                  ? bloodPressureInterval
                  : oxygenInterval
              }
              onChange={(text) => {
                if (selectedCommand.commandCode === "upload_interval_config")
                  setGpsInterval(text);
                else if (
                  selectedCommand.commandCode === "set_heart_rate_interval"
                )
                  setHrInterval(text);
                else if (
                  selectedCommand.commandCode === "set_temperature_frequency"
                )
                  setTempInterval(text);
                else if (
                  selectedCommand.commandCode === "set_blood_pressure_frequency"
                )
                  setBloodPressureInterval(text);
                else setOxygenInterval(text);
              }}
            />
          </View>
        );
      case "set_phone_book":
  // Fetch phone book when modal opens for the first time
  if (!phoneBookSettingsLoaded) {
    (async () => {
      try {
        const settings = await getPhoneBookState(deviceImei);
        console.log("Fetched phone book settings:", settings);

        let entries = [];
        if (Array.isArray(settings?.phone_white_list)) {
          entries = settings.phone_white_list.map((entry) => ({
            name: entry.name || "",
            phone: entry.phone || "",
          }));
        }
        if (entries.length === 0) {
          entries.push({ name: "", phone: "" });
        }

        setPhoneNumbers(entries);
      } catch (error) {
        console.error("Error fetching phone book settings:", error);
        setPhoneNumbers([{ name: "", phone: "" }]);
      } finally {
        setPhoneBookSettingsLoaded(true);
      }
    })();
  }

  return (
    <View style={styles.inputContainer}>
      {/* REMOVE the fixed height and let it expand naturally */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.phoneBookScrollView}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={styles.phoneBookScrollContent}
        nestedScrollEnabled={true}
        scrollEnabled={true}
      >
        {phoneNumbers.map((entry, index) => (
          <View key={index} style={styles.phoneBookEntryContainer}>
            {/* Entry Header */}
            <View style={styles.phoneBookEntryHeader}>
              <Text style={styles.entryNumber}>{t("functions.contact")} {index + 1}</Text>
              {phoneNumbers.length > 1 && (
                <TouchableOpacity
                  style={styles.removeButton}
                  onPress={() => {
                    const updatedNumbers = phoneNumbers.filter(
                      (_, i) => i !== index
                    );
                    setPhoneNumbers(updatedNumbers);
                  }}
                >
                  <MaterialIcons
                    name="remove"
                    size={20}
                    color={UI.danger}
                  />
                </TouchableOpacity>
              )}
            </View>

            {/* Name and Phone in Row */}
            <View style={styles.phoneBookInputRow}>
              {/* Name Input */}
              <View style={styles.inputFieldContainer}>
                <Text style={[styles.inputLabel, { alignSelf: isRTL ? "right" : "left" }]}>{t("functions.name")}</Text>
                <TextInput
                  style={[
                    styles.input,
                    styles.phoneBookInput,
                    { marginBottom: 0, textAlign: isRTL ? "right" : "left" }
                  ]}
                  placeholder={`${t('phonebook.namePlaceholder')} ${index + 1}`}
                  value={entry.name}
                  onChangeText={(text) => {
                    const newNumbers = [...phoneNumbers];
                    newNumbers[index].name = text;
                    setPhoneNumbers(newNumbers);
                  }}
                  returnKeyType="next"
                  onSubmitEditing={() => {
                    Keyboard.dismiss();
                  }}
                />
              </View>

              {/* Phone Input */}
              <View style={styles.inputFieldContainer}>
                <Text style={[styles.inputLabel, { alignSelf: isRTL ? "right" : "left" }]}>{t("functions.phone")}</Text>
                <TextInput
                  style={[
                    styles.input,
                    styles.phoneBookInput,
                    { marginBottom: 0, textAlign: isRTL ? "right" : "left" }
                  ]}
                  placeholder={t('phonebook.phonePlaceholder')}
                  value={entry.phone}
                  onChangeText={(text) => {
                    const newNumbers = [...phoneNumbers];
                    newNumbers[index].phone = text;
                    setPhoneNumbers(newNumbers);
                  }}
                  keyboardType="phone-pad"
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                />
              </View>
            </View>

            {/* Error message for invalid phone format */}
            {!/^\+?\d{10,15}$/.test(entry.phone.trim()) &&
              entry.phone.trim() && (
                <Text style={[styles.errorText, { marginStart: 0, marginTop: 5, alignSelf: isRTL ? "right" : "left" }]}>
                  {t("functions.invalidPhoneFormat")}
                </Text>
              )}
          </View>
        ))}

        {/* Add New Entry Button */}
        {phoneNumbers.length < 10 && (
          <TouchableOpacity
            style={styles.addEntryButton}
            onPress={() => {
              const updatedNumbers = [
                ...phoneNumbers,
                { name: "", phone: "" },
              ];
              setPhoneNumbers(updatedNumbers);
            }}
          >
            <View style={styles.addButtonContent}>
              <MaterialIcons
                name="add"
                size={22}
                color={UI.care}
              />
              <Text style={styles.addButtonText}>{t("functions.addNewContact")}</Text>
            </View>
          </TouchableOpacity>
        )}

        {/* Help Text */}
        <Text style={[styles.helpText, { alignSelf: isRTL ? "right" : "left" }]}>
              {t("functions.contactInstruction")}
        </Text>
      </ScrollView>
    </View>
  );
      case "fall_sensitivity":
        if (!fallSensitivitySettingsLoaded) {
          (async () => {
            try {
              const settings = await getFallSensState(deviceImei);
              console.log("Fetched fall sensitivity settings:", settings);
              // Extract the sensitivity level from the response
              const sensitivityValue =
                settings?.fall_sens_level?.toString() || "1";
              console.log("Setting fall sensitivity to:", sensitivityValue);
              setFallSensitivity(sensitivityValue);
            } catch (error) {
              console.error("Error fetching fall sensitivity settings:", error);
              setFallSensitivity("1");
            } finally {
              setFallSensitivitySettingsLoaded(true);
            }
          })();
        }

        const openModal = () => {
          setTempSelectedValue(fallSensitivity || "1");
          setModalVisible(true);
        };

        const closeModal = () => {
          setModalVisible(false);
        };

        const confirmSelection = () => {
          setFallSensitivity(tempSelectedValue);
          closeModal();
        };

        const handleValueSelect = (value) => {
          setTempSelectedValue(value.toString());
        };

        return (
          <View style={styles.inputContainer}>
            <TouchableOpacity style={styles.selectionField} onPress={openModal}>
              <Text style={styles.selectionLabel}>{t("functions.fallSensitivity")}</Text>
              <View style={styles.selectionValue}>
                <Text
                  style={[
                    styles.selectionPlaceholder,
                    fallSensitivity && styles.selectionValueText,
                  ]}
                >
                  {fallSensitivity || t("functions.pleaseChoose")}
                </Text>
                <Text style={styles.selectionArrow}>{isRTL ? "◀" : "▶"}</Text>
              </View>
            </TouchableOpacity>

            <Text style={[styles.helpText, { alignSelf: isRTL ? "right" : "left" }]}>
                  {t("functions.fallSensitivityDescription")}
            </Text>

            {/* Fall Sensitivity Modal */}
            <Portal>
              <Dialog
                visible={modalVisible}
                onDismiss={closeModal}
                style={styles.modalDialog}
              >
                <View style={{ width: '100%', alignSelf: isRTL ? 'flex-end' : 'flex-start', paddingHorizontal: 24, paddingTop: 24 }}>
                  <Text style={[styles.modalTitle, { alignSelf: isRTL ? "right" : "left" }]}>
                    {t("functions.fallSensitivity")}
                  </Text>
                </View>
                <Dialog.Content style={{backgroundColor: 'white'}}>
                  <View style={styles.modalContent}>
                    <Text style={[styles.modalText, { alignSelf: isRTL ? "right" : "center" }]}>
                      {t("functions.fallSensitivityModalText")}
                    </Text>

                    <View style={styles.numberSelector}>
                      <ScrollView
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={styles.numberScrollContent}
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((num) => (
                          <TouchableOpacity
                            key={num}
                            style={styles.numberItem}
                            onPress={() => handleValueSelect(num)}
                          >
                            <Text
                              style={[
                                styles.numberText,
                                tempSelectedValue === num.toString()
                                  ? styles.selectedNumber
                                  : styles.unselectedNumber,
                              ]}
                            >
                              {num}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    </View>
                  </View>
                </Dialog.Content>
                <Dialog.Actions>
                  <View style={[styles.modalActions, { flexDirection: isRTL ? "row-reverse" : "row" }]}>
                    <Button
                      mode="contained"
                      onPress={confirmSelection}
                      style={[styles.modalButton, styles.confirmButton]}
                      labelStyle={[
                        styles.modalButtonText,
                        styles.confirmButtonText,
                      ]}
                    >
                      {t("common.confirm")}
                    </Button>
                    <Button
                      mode="outlined"
                      onPress={closeModal}
                      style={[styles.modalButton, styles.cancelButton]}
                      labelStyle={styles.modalButtonText}
                    >
                      {t("common.cancel")}
                    </Button>
                  </View>
                </Dialog.Actions>
              </Dialog>
            </Portal>
          </View>
        );
        case "silent_mode_schedule":
  if (!silentModeSettingsLoaded) {
    (async () => {
      try {
        const settings = await getSilentModeScheduleState(deviceImei);
        console.log("Fetched silent mode settings:", settings);

        const schedules = [];
        
        // Parse the new API response format
        if (settings?.silent_mode_schedule_time && Array.isArray(settings.silent_mode_schedule_time)) {
          settings.silent_mode_schedule_time.forEach((scheduleObj, index) => {
            if (scheduleObj && typeof scheduleObj === 'object') {
              const { on_time, off_time, enable, days } = scheduleObj;
              
              // Parse start time (on_time) with validation
              let startTime = new Date();
              if (on_time && typeof on_time === 'string' && on_time.includes(':')) {
                const [startHours, startMinutes] = on_time.split(':').map(Number);
                if (!isNaN(startHours) && !isNaN(startMinutes)) {
                  startTime.setHours(startHours, startMinutes, 0, 0);
                } else {
                  startTime.setHours(22, 0, 0, 0); // Default to 10:00 PM
                }
              } else {
                startTime.setHours(22, 0, 0, 0); // Default to 10:00 PM
              }
              
              // Parse end time (off_time) with validation
              let endTime = new Date();
              if (off_time && typeof off_time === 'string' && off_time.includes(':')) {
                const [endHours, endMinutes] = off_time.split(':').map(Number);
                if (!isNaN(endHours) && !isNaN(endMinutes)) {
                  endTime.setHours(endHours, endMinutes, 0, 0);
                } else {
                  endTime.setHours(7, 0, 0, 0); // Default to 7:00 AM
                }
              } else {
                endTime.setHours(7, 0, 0, 0); // Default to 7:00 AM
              }
              
              schedules.push({
                startTime: new Date(startTime), // Create new instance to avoid reference issues
                endTime: new Date(endTime), // Create new instance to avoid reference issues
                switch: enable || "1",
                days: days || "0111110"
              });
            }
          });
        }
        
        // If no schedules found, create default
        if (schedules.length === 0) {
          const defaultStartTime = new Date();
          defaultStartTime.setHours(22, 0, 0, 0); // 10:00 PM
          const defaultEndTime = new Date();
          defaultEndTime.setHours(7, 0, 0, 0); // 7:00 AM next day
          
          schedules.push({
            startTime: new Date(defaultStartTime),
            endTime: new Date(defaultEndTime),
            switch: "1",
            days: "0111110" // Mon-Fri
          });
        }
        
        setSilentSchedules(schedules);
        console.log("Parsed silent mode schedules:", schedules);
      } catch (error) {
        console.error("Error fetching silent mode settings:", error);
        // Set default schedule with proper date objects
        const defaultStartTime = new Date();
        defaultStartTime.setHours(22, 0, 0, 0);
        const defaultEndTime = new Date();
        defaultEndTime.setHours(7, 0, 0, 0);
        
        setSilentSchedules([{
          startTime: new Date(defaultStartTime),
          endTime: new Date(defaultEndTime),
          switch: "1",
          days: "0111110"
        }]);
      } finally {
        setSilentModeSettingsLoaded(true);
      }
    })();
  }

  return (
    <View style={styles.inputContainer}>
      <ScrollView
        style={[styles.silentModeScrollView, { maxHeight: 400 }]}
        contentContainerStyle={styles.silentModeScrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled={true}
      >
        {silentSchedules.map((schedule, index) => (
          <View key={index} style={styles.scheduleContainer}>
            {/* Start and End Time Row */}
            <View style={[styles.alarmRow, { gap: 5, marginBottom: 10 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.timeLabel}>{t("functions.noonRest")}</Text>
                <TouchableOpacity
                  style={[styles.input, styles.timeButton]}
                  onPress={() => {
                    // Ensure we have a valid date
                    const validStartTime = schedule.startTime && !isNaN(schedule.startTime.getTime()) 
                      ? schedule.startTime 
                      : new Date();
                    setTimePickerConfig({
                      type: "silentSchedules",
                      index,
                      field: "startTime",
                    });
                    setShowTimePicker(true);
                  }}
                >
                  <Text style={styles.timeText}>
                    {schedule.startTime && !isNaN(schedule.startTime.getTime()) 
                      ? formatTime(schedule.startTime) 
                      : "Select start time"}
                  </Text>
                </TouchableOpacity>
              </View>
              
              <View style={{ flex: 1 }}>
                <Text style={styles.timeLabel}>{t("functions.eveningRest")}</Text>
                <TouchableOpacity
                  style={[styles.input, styles.timeButton]}
                  onPress={() => {
                    // Ensure we have a valid date
                    const validEndTime = schedule.endTime && !isNaN(schedule.endTime.getTime()) 
                      ? schedule.endTime 
                      : new Date();
                    setTimePickerConfig({
                      type: "silentSchedules",
                      index,
                      field: "endTime",
                    });
                    setShowTimePicker(true);
                  }}
                >
                  <Text style={styles.timeText}>
                    {schedule.endTime && !isNaN(schedule.endTime.getTime()) 
                      ? formatTime(schedule.endTime) 
                      : "Select end time"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Days Selection - Same as other functions */}
            <View style={[styles.alarmRow, { marginVertical: 0 }]}>
              <View style={{ flex:1 }}>
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: "bold",
                    marginBottom: 7,
                    color: UI.inkSoft,
                    lineHeight: Platform.OS === 'ios' ? 20 : 18,
                    includeFontPadding: false,
                    paddingTop: Platform.OS === 'ios' ? 1 : 0,
                  }}
                >
                  {t("functions.days")}
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    marginBottom: 15,
                  }}
                >
                  {[
                    "Mon",
                    "Tue",
                    "Wed",
                    "Thu",
                    "Fri",
                    "Sat",
                    "Sun",
                  ].map((day, dayIdx) => {
                    // Adjust day index to match Mon-Sun order (0=Mon, 6=Sun)
                    const adjustedDayIdx = dayIdx === 6 ? 0 : dayIdx + 1; // Convert to Sun-Sat order for API
                    const isSelected = schedule.days && schedule.days[adjustedDayIdx] === "1";
                    return (
                      <TouchableOpacity
                        key={day}
                        style={[styles.dayChip, isSelected && styles.dayChipActive]}
                        onPress={() => {
                          const newSchedules = [...silentSchedules];
                          let daysArr = schedule.days
                            ? schedule.days.split("")
                            : ["0", "0", "0", "0", "0", "0", "0"];
                          daysArr[adjustedDayIdx] = isSelected ? "0" : "1";
                          newSchedules[index].days = daysArr.join("");
                          setSilentSchedules(newSchedules);
                        }}
                      >
                        <Text
                          style={[styles.dayChipText, isSelected && styles.dayChipTextActive]}
                        >
                          {day[0]}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Enable Switch and Action Buttons */}
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    // backgroundColor: "#f5f5f5",
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 15 }}>
                    <Text style={styles.switchLabel}>{t("common.enable")}</Text>
                    <Switch
                      value={schedule.switch === "1"}
                      onValueChange={(val) => {
                        const newSchedules = [...silentSchedules];
                        newSchedules[index].switch = val ? "1" : "0";
                        setSilentSchedules(newSchedules);
                      }}
                      trackColor={{
                        false: UI.line,
                        true: UI.care,
                      }}
                      thumbColor={"#FFFFFF"}
                    />
                  </View>
                  
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    {silentSchedules.length < 3 && index === silentSchedules.length - 1 && (
                      <TouchableOpacity
                        style={[styles.addButton, {  }]}
                        onPress={() => {
                          const defaultStartTime = new Date();
                          defaultStartTime.setHours(22, 0, 0, 0);
                          const defaultEndTime = new Date();
                          defaultEndTime.setHours(7, 0, 0, 0);
                          
                          setSilentSchedules([
                            ...silentSchedules,
                            {
                              startTime: new Date(defaultStartTime),
                              endTime: new Date(defaultEndTime),
                              switch: "1",
                              days: "0111110"
                            }
                          ]);
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center" }}>
                          <Text style={styles.switchLabel}>{t("common.add")}</Text>
                          <MaterialIcons
                            name="add"
                            size={24}
                            color={UI.care}
                          />
                        </View>
                      </TouchableOpacity>
                    )}
                    {silentSchedules.length > 1 && (
                      <TouchableOpacity
                        style={[styles.removeButton, { marginStart: 0 }]}
                        onPress={() => {
                          setSilentSchedules(
                            silentSchedules.filter((_, i) => i !== index)
                          );
                        }}
                      >
                        <MaterialIcons
                          name="remove"
                          size={24}
                          color={UI.danger}
                        />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </View>
            </View>
          </View>
        ))}
      </ScrollView>
      <Text style={[styles.helpText, { alignSelf: isRTL ? "right" : "left" }]}>
              {t("functions.silentModeFormat")}
      </Text>
    </View>
  );

      case "fall_detection":
      case "sos_sms_alert_switch":
      case "auto_answer_switch":
      case "stranger_call_switch":
      case "dev_message_switch":
      case "detach_alert_switch":
      case "lowbat_sms_config":
      case "step_counting_switch":
        // Special handling for fall detection
        if (
          selectedCommand.commandCode === "fall_detection" &&
          !fallDetectionSettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getFallDetectionState(deviceImei);
              const enableValue =
                settings?.fall_detection?.enable ||
                settings?.fall_detection_enable ||
                "0";
              setFallDetectionSwitch(enableValue === "1");
            } catch (error) {
              console.error("Error fetching fall detection settings:", error);
              setFallDetectionSwitch(false);
            } finally {
              setFallDetectionSettingsLoaded(true);
            }
          })();
        }

        // Special handling for SOS SMS alert
        if (
          selectedCommand.commandCode === "sos_sms_alert_switch" &&
          !sosSmsSettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getSosSmsAlertSwitchState(deviceImei);
              console.log("Fetched SOS SMS settings:", settings);
              // Handle the response format {"sos_sms_alert_enable": "1"}
              const enableValue = settings?.sos_sms_alert_enable || "0";
              console.log("Setting SOS SMS switch to:", enableValue === "1");
              setSosSmsSwitch(enableValue === "1");
            } catch (error) {
              console.error("Error fetching SOS SMS settings:", error);
              setSosSmsSwitch(false);
            } finally {
              setSosSmsSettingsLoaded(true);
            }
          })();
        }

        // Special handling for stranger call switch
        if (
          selectedCommand.commandCode === "stranger_call_switch" &&
          !strangerCallSettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getStrangerCallSwitchState(deviceImei);
              console.log("Fetched stranger call settings:", settings);

              // Handle the response format {"stranger_call_enable": "1"}
              const enableValue = settings?.stranger_call_enable || "0";
              console.log(
                "Setting stranger call switch to:",
                enableValue === "1"
              );
              setStrangerCallSwitch(enableValue === "1");
            } catch (error) {
              console.error("Error fetching stranger call settings:", error);
              setStrangerCallSwitch(false);
            } finally {
              setStrangerCallSettingsLoaded(true);
            }
          })();
        }

        // Special handling for auto answer switch
        if (
          selectedCommand.commandCode === "auto_answer_switch" &&
          !autoAnswerSettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getAutoAnswerSwitchState(deviceImei);
              console.log("Fetched auto answer settings:", settings);

              // Handle different response formats
              const enableValue =
                settings?.auto_answer_switch?.enable ||
                settings?.auto_answer_enable ||
                "0";
              setAutoAnswerSwitch(enableValue === "1");
            } catch (error) {
              console.error("Error fetching auto answer settings:", error);
              setAutoAnswerSwitch(false);
            } finally {
              setAutoAnswerSettingsLoaded(true);
            }
          })();
        }

        // Special handling for low battery SMS config
        if (
          selectedCommand.commandCode === "lowbat_sms_config" &&
          !lowBatterySmsSettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getLowBatterySmsConfigState(deviceImei);
              console.log("Fetched low battery SMS settings:", settings);

              // Handle different response formats
              const enableValue =
                settings?.lowbat_sms_config?.enable ||
                settings?.lowbat_sms_enable ||
                "0";
              setLowBatterySmsSwitch(enableValue === "1");
            } catch (error) {
              console.error("Error fetching low battery SMS settings:", error);
              setLowBatterySmsSwitch(false);
            } finally {
              setLowBatterySmsSettingsLoaded(true);
            }
          })();
        }

        // Special handling for detach alert switch
        if (
          selectedCommand.commandCode === "detach_alert_switch" &&
          !detachAlertSettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getDetachAlertSwitchState(deviceImei);
              console.log("Fetched detach alert settings:", settings);

              // Handle different response formats
              const enableValue =
                settings?.detach_alert_switch?.enable ||
                settings?.detach_alert_enable ||
                "0";
              setDetachAlertSwitch(enableValue === "1");
            } catch (error) {
              console.error("Error fetching detach alert settings:", error);
              setDetachAlertSwitch(false);
            } finally {
              setDetachAlertSettingsLoaded(true);
            }
          })();
        }

        // Special handling for step counting switch
        if (
          selectedCommand.commandCode === "step_counting_switch" &&
          !stepCountingSettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getStepCountingSwitchState(deviceImei);
              console.log("Fetched step counting settings:", settings);

              // Handle different response formats
              const enableValue =
                settings?.step_counting_switch?.enable ||
                settings?.step_counting_enable ||
                "0";
              setStepCountingSwitch(enableValue === "1");
            } catch (error) {
              console.error("Error fetching step counting settings:", error);
              setStepCountingSwitch(false);
            } finally {
              setStepCountingSettingsLoaded(true);
            }
          })();
        }

        // Special handling for dev message switch
        if (
          selectedCommand.commandCode === "dev_message_switch" &&
          !devMessageSettingsLoaded
        ) {
          (async () => {
            try {
              const settings = await getDevMessageSwitchState(deviceImei);
              console.log("Fetched dev message settings:", settings);
              // Handle both response formats:
              const enableValue =
                settings?.dev_message_switch?.enable ||
                settings?.dev_message_enable ||
                "0";
              setDevMessageSwitch(enableValue === "1");
            } catch (error) {
              console.error("Error fetching dev message settings:", error);
              setDevMessageSwitch(false);
            } finally {
              setDevMessageSettingsLoaded(true);
            }
          })();
        }
        return (
          <View style={styles.inputContainer}>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{t("common.enable")}</Text>
              <Switch
                value={
                  selectedCommand.commandCode === "auto_answer_switch"
                    ? autoAnswerSwitch
                    : selectedCommand.commandCode === "fall_detection"
                    ? fallDetectionSwitch
                    : selectedCommand.commandCode === "sos_sms_alert_switch"
                    ? sosSmsSwitch
                    : selectedCommand.commandCode === "stranger_call_switch"
                    ? strangerCallSwitch
                    : selectedCommand.commandCode === "dev_message_switch"
                    ? devMessageSwitch
                    : selectedCommand.commandCode === "detach_alert_switch"
                    ? detachAlertSwitch
                    : selectedCommand.commandCode === "lowbat_sms_config"
                    ? lowBatterySmsSwitch
                    : stepCountingSwitch
                }
                onValueChange={(newValue) => {
                  console.log(
                    `Switch toggled for ${selectedCommand.commandCode}, newValue: ${newValue}`
                  );
                  handleSwitchToggle(selectedCommand.commandCode, newValue);
                }}
                trackColor={{ false: UI.line, true: UI.care }}
                thumbColor={"#FFFFFF"}
              />
            </View>
          </View>
        );
      case "drink_remind_alarm":
        if (!drinkSettingsLoaded) {
          (async () => {
            try {
              const settings = await getDrinkRemindAlarmState(deviceImei);
              console.log("Fetched drink reminder settings:", settings);

              if (settings?.drink_remind_alarm) {
                const { enable, interval } = settings.drink_remind_alarm;
                setDrinkInterval(interval?.toString() || "");
                setDrinkEnable(enable === "1");
                setIntervalModified(false);
              }
            } catch (error) {
              console.error("Error fetching drink reminder settings:", error);
            } finally {
              setDrinkSettingsLoaded(true);
            }
          })();
        }

        const handleSaveInterval = async () => {
          setLoading(true);
          try {
            const deviceIdStr = String(deviceImei).trim();
            if (!deviceIdStr || !/^\d+$/.test(deviceIdStr))
              throw new Error("Invalid device ID");

            const payload = {
              device_id: deviceIdStr,
              interval: parseInt(drinkInterval) || 0,
              enable: drinkEnable ? "1" : "0",
            };

            console.log("Saving drink reminder with payload:", payload);
            const result = await setDrinkRemindAlarm(
              payload.device_id,
              payload.interval,
              payload.enable
            );

            if (
              result?.status &&
              result.status !== 200 &&
              result.status !== 201
            ) {
              console.log("Error saving drink reminder:", result);
              setResponse({
                error: result.message || "Failed to save settings",
              });
            } else {
              setResponse({
                success: true,
                message:
                  result.message ||
                  "Drink reminder settings saved successfully",
              });
              setIntervalModified(false); // Reset modified state after successful save
            }
            setResponseVisible(true);
          } catch (error) {
            console.error("Error saving drink reminder:", error);
            setResponse({ error: error.message || "Failed to save settings" });
            setResponseVisible(true);
          } finally {
            setLoading(false);
          }
        };

        return (
          <View style={styles.inputContainer}>
            <TextInput
              style={[inputStyle, { textAlign: isRTL ? "right" : "left" }]}
              placeholder={t("functions.intervalHours")}
              value={drinkInterval}
              onChangeText={(text) => {
                setDrinkInterval(text);
                setIntervalModified(true);
              }}
              keyboardType="numeric"
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
            />

            <View style={styles.switchRow}>
              <Text style={[styles.switchLabel, { textAlign: isRTL ? "right" : "left" }]}>{t("common.enable")}</Text>
              <Switch
                value={drinkEnable}
                onValueChange={(newValue) => {
                  console.log(
                    `Switch toggled for drink_remind_alarm, newValue: ${newValue}`
                  );
                  handleSwitchToggle("drink_remind_alarm", newValue);
                }}
                trackColor={{ false: UI.line, true: UI.care }}
                thumbColor={"#FFFFFF"}
              />
            </View>
            {intervalModified && (
              <Button
                mode="contained"
                onPress={handleSaveInterval}
                style={{
                  borderRadius: 8,
                  paddingVertical: 10,
                }}
                disabled={!drinkInterval || loading}
              >
                {loading ? <ActivityIndicator color="#fff" /> : "Save"}
              </Button>
            )}
          </View>
        );

        case "sedentary_alarm":
          // Fetch sedentary alarm settings when modal opens for the first time
          if (!sedentarySettingsLoaded) {
            (async () => {
              try {
                const settings = await getSedentaryAlarmState(deviceImei);
                console.log("Fetched sedentary alarm settings:", settings);
        
                if (settings?.sedentary_alarm) {
                  const {
                    enable,
                    interval,
                    NoonRest,
                    EveningRest,
                  } = settings.sedentary_alarm;
        
                  console.log("Setting sedentary state:", {
                    interval,
                    enable,
                    NoonRest,
                    EveningRest
                  });
        
                  // Parse interval
                  setSedentaryInterval(interval?.toString() || "0");
        
                  // Set NoonRest - ensure we have valid dates
                  if (NoonRest && NoonRest.start && NoonRest.end) {
                    setSedentaryNoonRest({
                      start: NoonRest.start instanceof Date ? NoonRest.start : new Date(NoonRest.start),
                      end: NoonRest.end instanceof Date ? NoonRest.end : new Date(NoonRest.end),
                      switch: NoonRest.switch || "0",
                    });
                  } else {
                    // Set default noon rest times
                    const noonStart = new Date();
                    noonStart.setHours(12, 0, 0, 0);
                    const noonEnd = new Date();
                    noonEnd.setHours(13, 0, 0, 0);
                    setSedentaryNoonRest({
                      start: noonStart,
                      end: noonEnd,
                      switch: "0",
                    });
                  }
        
                  // Set EveningRest - ensure we have valid dates
                  if (EveningRest && EveningRest.start && EveningRest.end) {
                    setSedentaryEveningRest({
                      start: EveningRest.start instanceof Date ? EveningRest.start : new Date(EveningRest.start),
                      end: EveningRest.end instanceof Date ? EveningRest.end : new Date(EveningRest.end),
                      switch: EveningRest.switch || "0",
                    });
                  } else {
                    // Set default evening rest times
                    const eveningStart = new Date();
                    eveningStart.setHours(18, 0, 0, 0);
                    const eveningEnd = new Date();
                    eveningEnd.setHours(19, 0, 0, 0);
                    setSedentaryEveningRest({
                      start: eveningStart,
                      end: eveningEnd,
                      switch: "0",
                    });
                  }
        
                  // Set enable state
                  setSedentaryEnable(enable === "1");
                }
              } catch (error) {
                console.error("Error fetching sedentary alarm settings:", error);
                // Reset to meaningful defaults if error occurs
                const defaultNoonStart = new Date();
                defaultNoonStart.setHours(12, 0, 0, 0);
                const defaultNoonEnd = new Date();
                defaultNoonEnd.setHours(13, 0, 0, 0);
                const defaultEveningStart = new Date();
                defaultEveningStart.setHours(18, 0, 0, 0);
                const defaultEveningEnd = new Date();
                defaultEveningEnd.setHours(19, 0, 0, 0);
                
                setSedentaryInterval("0");
                setSedentaryNoonRest({
                  start: defaultNoonStart,
                  end: defaultNoonEnd,
                  switch: "0",
                });
                setSedentaryEveningRest({
                  start: defaultEveningStart,
                  end: defaultEveningEnd,
                  switch: "0",
                });
                setSedentaryEnable(false);
              } finally {
                setSedentarySettingsLoaded(true);
              }
            })();
          }
        
          return (
            <View style={styles.inputContainer}>
              <ScrollView
                style={{ maxHeight: 350 }}
                contentContainerStyle={{ paddingBottom: 20 }}
                showsVerticalScrollIndicator={false}
              >
                <Text style={[styles.label, { alignSelf: isRTL ? "right" : "left" }]}>{t("functions.interval")}</Text>
                <TextInput
                  style={[inputStyle, { textAlign: isRTL ? "right" : "left" }]}
                  placeholder={t("functions.enterInterval")}
                  value={sedentaryInterval}
                  onChangeText={(text) => {
                    setSedentaryInterval(text);
                  }}
                  keyboardType="numeric"
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                />
        
                <Text style={[styles.label, { marginTop: 15, fontWeight:'bold', alignSelf: isRTL ? "right" : "left" }]}>{t("functions.noonRest")}</Text>
                <View style={[{ flexDirection: "row", marginTop: 10, gap: 10 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.timeLabel, { fontWeight:'normal', alignSelf: isRTL ? "right" : "left" }]}>{t("functions.startTime")}</Text>
                    <TouchableOpacity
                      style={[inputStyle, styles.timeButton]}
                      onPress={() => {
                        setTimePickerConfig({
                          type: "sedentaryNoonRest",
                          index: 0,
                          field: "start",
                        });
                        setShowTimePicker(true);
                      }}
                    >
                      <Text style={styles.timeText}>
                        {formatTime(sedentaryNoonRest.start) || "Select Start"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.timeLabel, { fontWeight:'normal', alignSelf: isRTL ? "right" : "left" }]}>{t("functions.endTime")}</Text>
                    <TouchableOpacity
                      style={[inputStyle, styles.timeButton]}
                      onPress={() => {
                        setTimePickerConfig({
                          type: "sedentaryNoonRest",
                          index: 0,
                          field: "end",
                        });
                        setShowTimePicker(true);
                      }}
                    >
                      <Text style={styles.timeText}>
                        {formatTime(sedentaryNoonRest.end) || "Select End"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
                
                <View style={[styles.switchRow, { justifyContent:"flex-start",gap:30, marginTop:15 }]}>
                  <Text style={[styles.switchLabel, { alignSelf: isRTL ? "right" : "left" }]}>{t("common.enable")}</Text>
                  <Switch
                    value={sedentaryNoonRest.switch === "1"}
                    onValueChange={(val) => {
                      setSedentaryNoonRest((prev) => ({
                        ...prev,
                        switch: val ? "1" : "0",
                      }));
                    }}
                    trackColor={{ false: UI.line, true: UI.care }}
                    thumbColor={"#FFFFFF"}
                  />
                </View>
        
                <Text style={[styles.label, { marginTop: 15,fontWeight:'bold', alignSelf: isRTL ? "right" : "left" }]}>{t("functions.eveningRest")}</Text>
                <View style={[{ flexDirection: "row", marginTop: 10, gap: 10 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.timeLabel, { fontWeight:'normal', alignSelf: isRTL ? "right" : "left" }]}>{t("functions.startTime")}</Text>
                    <TouchableOpacity
                      style={[inputStyle, styles.timeButton]}
                      onPress={() => {
                        setTimePickerConfig({
                          type: "sedentaryEveningRest",
                          index: 0,
                          field: "start",
                        });
                        setShowTimePicker(true);
                      }}
                    >
                      <Text style={styles.timeText}>
                        {formatTime(sedentaryEveningRest.start) || "Select Start"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.timeLabel, { fontWeight:'normal', alignSelf: isRTL ? "right" : "left" }]}>{t("functions.endTime")}</Text>
                    <TouchableOpacity
                      style={[inputStyle, styles.timeButton]}
                      onPress={() => {
                        setTimePickerConfig({
                          type: "sedentaryEveningRest",
                          index: 0,
                          field: "end",
                        });
                        setShowTimePicker(true);
                      }}
                    >
                      <Text style={styles.timeText}>
                        {formatTime(sedentaryEveningRest.end) || "Select End"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
                
                <View style={[styles.switchRow, { justifyContent:"flex-start",gap:30, marginTop:15 }]}>
                  <Text style={[styles.switchLabel, { alignSelf: isRTL ? "right" : "left" }]}>{t("common.enable")}</Text>
                  <Switch
                    value={sedentaryEveningRest.switch === "1"}
                    onValueChange={(val) => {
                      setSedentaryEveningRest((prev) => ({
                        ...prev,
                        switch: val ? "1" : "0",
                      }));
                    }}
                    trackColor={{ false: UI.line, true: UI.care }}
                    thumbColor={"#FFFFFF"}
                  />
                </View>
        
                <View style={[styles.switchRow, { justifyContent:"flex-start",gap:15, marginTop:15 }]}>
                  <Text style={[styles.switchLabel, { alignSelf: isRTL ? "right" : "left" }]}>{t("functions.enableAlarm")}</Text>
                  <Switch
                    value={sedentaryEnable}
                    onValueChange={(newValue) => {
                      console.log(`Switch toggled for sedentary_alarm, newValue: ${newValue}`);
                      handleSwitchToggle("sedentary_alarm", newValue);
                    }}
                    trackColor={{ false: UI.line, true: UI.care }}
                    thumbColor={"#FFFFFF"}
                  />
                </View>
              </ScrollView>
            </View>
          );

      case "power":
        // Fetch power settings when modal opens for the first time
        if (!powerSettingsLoaded) {
          (async () => {
            try {
              const settings = await getPowerState(deviceImei);
              console.log("Fetched power settings:", settings);

              // Parse power on time
              if (settings?.on_time) {
                const [onHours, onMinutes] = settings.on_time
                  .split(":")
                  .map(Number);
                const newOnTime = new Date();
                newOnTime.setHours(onHours, onMinutes, 0, 0);
                setPowerOnTime(newOnTime);
              }

              // Parse power off time
              if (settings?.off_time) {
                const [offHours, offMinutes] = settings.off_time
                  .split(":")
                  .map(Number);
                const newOffTime = new Date();
                newOffTime.setHours(offHours, offMinutes, 0, 0);
                setPowerOffTime(newOffTime);
              }

              // Set enable state
              if (settings?.enable) {
                setPowerEnable(settings.enable === "1");
              }
            } catch (error) {
              console.error("Error fetching power settings:", error);
              // Keep default values if fetch fails
              setPowerOnTime(new Date());
              setPowerOffTime(new Date());
              setPowerEnable(false);
            } finally {
              setPowerSettingsLoaded(true);
            }
          })();
        }

        return (
          <View style={styles.inputContainer}>
            <View style={{ gap: 10 }}>
              {/* Power On Time */}
              <View>
                <Text style={[styles.label, { alignSelf: isRTL ? "right" : "left" }]}>{t("functions.powerOnTime")}</Text>
                <TouchableOpacity
                  style={[inputStyle, styles.timeButton]}
                  onPress={() => {
                    setTimePickerConfig({
                      type: "power",
                      index: 0,
                      field: "on",
                    });
                    setShowTimePicker(true);
                  }}
                >
                  <Text style={styles.timeText}>
                    {formatTime(powerOnTime) || t("functions.selectOnTime")}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Power Off Time */}
              <View>
                <Text style={[styles.label, { alignSelf: isRTL ? "right" : "left" }]}>{t("functions.powerOffTime")}</Text>
                <TouchableOpacity
                  style={[inputStyle, styles.timeButton]}
                  onPress={() => {
                    setTimePickerConfig({
                      type: "power",
                      index: 0,
                      field: "off",
                    });
                    setShowTimePicker(true);
                  }}
                >
                  <Text style={styles.timeText}>
                    {formatTime(powerOffTime) || t("functions.selectOffTime")}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{t("common.enable")}</Text>
              <Switch
                value={powerEnable}
                onValueChange={(newValue) => {
                  console.log(
                    `Switch toggled for power, newValue: ${newValue}`
                  );
                  handleSwitchToggle("power", newValue);
                }}
                trackColor={{ false: UI.line, true: UI.care }}
                thumbColor={"#FFFFFF"}
              />
            </View>
          </View>
        );
      default:
        return null;
    }
  };
  const handleSwitchToggle = async (commandCode, newValue) => {
    console.log("handleSwitchToggle called with:", {
      commandCode,
      newValue,
      deviceImei,
    });
    
    const command = menuItems.find((item) => item.commandCode === commandCode);
    if (!command) {
      console.error("No command found for code:", commandCode);
      setResponse({ error: "Command not found" });
      setResponseVisible(true);
      return;
    }
  
    console.log("Command found:", command.title, command.commandCode);
  
    setSelectedCommand(command);
    setLoading(true);
    setConfirmVisible(false);
    
    try {
      const deviceIdStr = String(deviceImei).trim();
      if (!deviceIdStr || !/^\d+$/.test(deviceIdStr))
        throw new Error("Invalid device ID");
      
      const payload = getCommandPayload(command, newValue);
      console.log("Payload:", payload);
      
      let result;
      
      // Special handling for sedentary alarm to preserve settings when disabling
      if (commandCode === "sedentary_alarm") {
        // For sedentary alarm, we need to send the current state even when disabling
        result = await setSedentaryAlarm(
          deviceIdStr,
          sedentaryInterval || "0",
          newValue ? "1" : "0",
          sedentaryNoonRest,
          sedentaryEveningRest
        );
      } else {
        // Default case for other commands
        result = await command.apiFunc(...Object.values(payload));
      }
      
      console.log("handleSwitchToggle - API result:", result);
  
      if (result?.status && result.status !== 200 && result.status !== 201) {
        console.log("handleSwitchToggle - Error response detected:", result);
        setResponse({ error: result.message || "Failed to send command" });
      } else {
        // Update state only after successful API call
        const setter =
          commandCode === "auto_answer_switch"
            ? setAutoAnswerSwitch
            : commandCode === "fall_detection"
            ? setFallDetectionSwitch
            : commandCode === "stranger_call_switch"
            ? setStrangerCallSwitch
            : commandCode === "dev_message_switch"
            ? setDevMessageSwitch
            : commandCode === "detach_alert_switch"
            ? setDetachAlertSwitch
            : commandCode === "lowbat_sms_config"
            ? setLowBatterySmsSwitch
            : commandCode === "sos_sms_alert_switch"
            ? setSosSmsSwitch
            : commandCode === "step_counting_switch"
            ? setStepCountingSwitch
            : commandCode === "drink_remind_alarm"
            ? setDrinkEnable
            : commandCode === "sedentary_alarm"
            ? setSedentaryEnable
            : commandCode === "power"
            ? setPowerEnable
            : null;
            
        if (setter) setter(newValue);
        
        setResponse({
          success: true,
          message: result.message || t('functions.commandSentSuccess'),
        });
      }
      setResponseVisible(true);
    } catch (error) {
      console.error("handleSwitchToggle - Command error:", error);
      setResponse({ error: error.message || "Failed to send command" });
      setResponseVisible(true);
    } finally {
      setLoading(false);
    }
  };
  const resetSwitchState = (commandCode) => {
    switch (commandCode) {
      case "drink_remind_alarm":
        setDrinkInterval("");
        setDrinkEnable(false);
        break;
      case "fall_sensitivity":
        setFallSensitivity("");
        setFallSensitivitySettingsLoaded(false);
        break;
      case "reminder":
        setReminderAlarmSwitch(false);
        break;
      case "sedentary_alarm":
        setSedentaryInterval("");
        setSedentaryNoonRest({
          start: new Date(),
          end: new Date(),
          switch: "1",
        });
        setSedentaryEveningRest({
          start: new Date(),
          end: new Date(),
          switch: "1",
        });
        setSedentaryEnable(false);
        break;
      case "power":
        setPowerOnTime(new Date());
        setPowerOffTime(new Date());
        setPowerEnable(false);
        setPowerSettingsLoaded(false);
        break;
    }
  };

  const handleLongPress = async (item) => {
    switch (item?.title) {
      case "Video chat":
        console.log("Calling handleVideoChat");
        handleVideoChat();
        break;
      case "Real-time position":
        await sendLocation();
        break;
      case "Find device":
        await findDevice();
        break;
      default:
        handleCommandPress(item);
    }
  };

  const sendLocation = async () => {
    setLoading(true);
    try {
      const deviceIdStr = String(deviceImei).trim();
      if (!deviceIdStr || !/^\d+$/.test(deviceIdStr))
        throw new Error("Invalid device ID");

      const response = await sendLocationCommand(deviceIdStr);

      // Use the actual message from API response
      const successMessage =
        response.message || "Location request sent successfully";

      Alert.alert("Success", successMessage, [{ text: "OK" }]);
    } catch (error) {
      Alert.alert("Error", `Failed to send location request: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const restart = async () => {
    setLoading(true);
    try {
      const deviceIdStr = String(deviceImei).trim();
      if (!deviceIdStr || !/^\d+$/.test(deviceIdStr))
        throw new Error("Invalid device ID");
      await sendResetCommand(deviceIdStr);
      Alert.alert("Success", "Restart command sent successfully");
    } catch (error) {
      Alert.alert("Error", `Failed to restart: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const findDevice = async () => {
    setLoading(true);
    try {
      const deviceIdStr = String(deviceImei).trim();
      if (!deviceIdStr || !/^\d+$/.test(deviceIdStr))
        throw new Error("Invalid device ID");
      await sendFindDeviceCommand(deviceIdStr);
      Alert.alert("Success", "Find device command sent successfully");
    } catch (error) {
      Alert.alert("Error", `Failed to find device: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    setLoading(true);
    try {
      const deviceIdStr = String(deviceImei).trim();
      if (!deviceIdStr || !/^\d+$/.test(deviceIdStr))
        throw new Error(t('functions.invalidDeviceId'));

      if (selectedCommand?.commandCode === "sos_number_config") {
        const validNumbers = sosNumbers
          .map((num) => num.trim())
          .filter((num) => num && /^\+?\d{10,15}$/.test(num));
        if (!validNumbers.length) {
          throw new Error(t('functions.sosNumberRequired'));
        }
      }
      if (selectedCommand?.commandCode === "upload_interval_config") {
        if (!gpsInterval || gpsInterval === "0") {
          throw new Error(t('functions.uploadIntervalRequired'));
        }
        if (!isValidInterval(gpsInterval)) {
          throw new Error(t('functions.intervalRange'));
        }
      }
      if (
        selectedCommand?.commandCode === "set_heart_rate_interval" ||
        selectedCommand?.commandCode === "set_temperature_frequency" ||
        selectedCommand?.commandCode === "set_blood_pressure_frequency" ||
        selectedCommand?.commandCode === "set_oxygen_frequency"
      ) {
        const intervalValue =
          selectedCommand.commandCode === "set_heart_rate_interval"
            ? hrInterval
            : selectedCommand.commandCode === "set_temperature_frequency"
            ? tempInterval
            : selectedCommand.commandCode === "set_blood_pressure_frequency"
            ? bloodPressureInterval
            : oxygenInterval;

        if (!intervalValue || intervalValue === "0" || isNaN(intervalValue)) {
          throw new Error(t('functions.intervalRequired'));
        }
        if (!isValidInterval(intervalValue)) {
          throw new Error(t('functions.intervalRange'));
        }
      }
      if (selectedCommand?.commandCode === "set_phone_book") {
        const validPhoneNumbers = phoneNumbers.filter(
          (entry) => entry.name.trim() && entry.phone.trim()
        );
        if (!validPhoneNumbers.length) {
          throw new Error(
            t('functions.phoneBookRequired')
          );
        }
        validPhoneNumbers.forEach((entry) => {
          if (!/^\+?\d{10,15}$/.test(entry.phone.trim())) {
            throw new Error(t('functions.invalidPhoneFormatWithPlaceholder', { name: entry.name }));
          }
        });
      }

      const payload = getCommandPayload(selectedCommand);
      console.log("handleConfirm - Sending payload:", payload);
      let result;
if (selectedCommand?.apiFunc) {
  console.log(
    "handleConfirm - Calling apiFunc:",
    selectedCommand.apiFunc.name,
    "Payload:",
    payload
  );
  
  // Special handling for commands that need specific parameter format
  if (selectedCommand.commandCode === "set_phone_book") {
    result = await setPhoneBook(payload.device_id, payload.phone_list);
  } else if (selectedCommand.commandCode === "reminder") {
    result = await setReminderAlarm(deviceIdStr, alarms.slice(0, 3));
  } else if (selectedCommand.commandCode === "sleep_alarm") {
    result = await setSleepAlarm(deviceIdStr, {
      alarm1: payload.alarm1,
      alarm2: payload.alarm2,
    });
  } else if (selectedCommand.commandCode === "wakeup_alarm") {
    result = await setWakeupAlarm(deviceIdStr, {
      alarm1: payload.alarm1,
      alarm2: payload.alarm2,
    });
  } else if (selectedCommand.commandCode === "silent_mode_schedule") {
    const { device_id, ...times } = payload;
    result = await setSilentModeSchedule(device_id, times);
  } else if (selectedCommand.commandCode === "medication_alarm") {
    result = await setMedicationAlarm(
      deviceIdStr,
      ...alarms.slice(0, 3).map((alarm) => formatTime(alarm.time))
    );
  } else {
    // Default case - spread the payload object as parameters
    result = await selectedCommand.apiFunc(...Object.values(payload));
  }
} else {
        result = await sendCommand({
          CommandCode: selectedCommand.commandCode,
          CommandContent: null,
        });
      }
      console.log("handleConfirm - API result:", result);

      if (result?.status && result.status !== 200 && result.status !== 201) {
        console.log("handleConfirm - Error response detected:", result);
        setResponse({ error: result.message || t('functions.commandFailed') });
      } else {
        setResponse({
          success: true,
          message: result.message || t('functions.commandSentSuccess'),
        });
        closeDetail();
      }
      setResponseVisible(true);
      resetSwitchState(selectedCommand.commandCode);
    } catch (error) {
      console.error("handleConfirm - Command error:", error);
      const errorMessage =
        error.message ||
        (error.message ? error.message : t('functions.commandFailed'));
      console.log(
        "handleConfirm - Command error details:",
        JSON.stringify(error, null, 2)
      );
      setResponse({ error: errorMessage });
      setResponseVisible(true);
    } finally {
      setLoading(false);
      // setSosNumbers(["", ""]);
      setCenterNumber("");
      // setAlarms([{ time: new Date(), switch: "1", frequency: "2" }]);
      // setGpsInterval("");
      // setHrInterval("");
      // setTempInterval("");
      // setPhoneNumbers([{ name: "", phone: "" }]);
      // setSilentSchedules([
      //   { time: new Date(), switch: "1", frequency: "3", days: "0111110" },
      // ]);
      // setFlipTimeRange({ start: new Date(), end: new Date() });
      // setBloodPressureInterval("");
      // setOxygenInterval("");
    }
  };

  const detailCategory = CATEGORY_OF[selectedCommand?.commandCode] || "device";
  const detailColors = CATEGORY_COLORS[detailCategory];
  const detailIsToggle = TOGGLE_COMMANDS.has(selectedCommand?.commandCode);
  const detailIsAction = ACTION_COMMANDS.has(selectedCommand?.commandCode);

  return (
    <View style={[styles.container, { backgroundColor: UI.canvas }]}>
      <SharedHeader title={t("tabs.functions")} />
      <View style={styles.container}>
        {loadingImei ? (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size={36} color={UI.care} />
            <Text style={styles.loadingOverlayText}>
              {t("home.loadingDeviceData")}
            </Text>
          </View>
        ) : (
          <FunctionGrid
            items={menuItems}
            renderIcon={renderIcon}
            deviceImei={deviceImei}
            disabled={loadingImei || !deviceImei}
            t={t}
            onSelect={(item) => {
              if (item.onClick) {
                item.onClick();
              } else {
                handleLongPress(item);
              }
            }}
          />
        )}
      </View>

      <FunctionDetailPage
        visible={confirmVisible}
        onClose={closeDetail}
        title={selectedCommand?.title}
        icon={selectedCommand ? renderIcon(selectedCommand, 28, detailColors.fg) : null}
        colors={detailColors}
        categoryLabel={t(`functions.category.${detailCategory}`)}
        helperText={
          detailIsToggle
            ? t("functions.toggleSendCommand")
            : t("functions.confirmSendCommand")
        }
        instantNote={detailIsToggle ? t("functions.instantNote") : null}
        sectionLabel={t("functions.settingsSection")}
        primaryLabel={
          detailIsToggle
            ? null
            : detailIsAction
            ? t("functions.send")
            : t("functions.saveToWatch")
        }
        onPrimary={handleConfirm}
        primaryLoading={loading}
        primaryDisabled={
          selectedCommand?.commandCode === "sos_number_config" &&
          !sosNumbers.some((num) => num.trim() && /^\+?\d{10,15}$/.test(num.trim()))
        }
      >
        {renderCommandInputs()}
      </FunctionDetailPage>

      <Portal>
        <Dialog
          visible={responseVisible}
          onDismiss={() => setResponseVisible(false)}
          style={styles.dialog}
        >
          <Dialog.Title
            style={[
              styles.dialogTitle,
              {
                color: response?.error
                  ? GlobalColors.error
                  : GlobalColors.success,
              },
            ]}
          >
            {response?.error ? t('common.error') : t('common.success')}
          </Dialog.Title>
          <Dialog.Content>
            <View style={styles.dialogContent}>
              <View
                style={[
                  styles.dialogIconContainer,
                  {
                    backgroundColor: response?.error
                      ? `${GlobalColors.error}15`
                      : `${GlobalColors.success}15`,
                  },
                ]}
              >
                <MaterialIcons
                  name={response?.error ? "error" : "check-circle"}
                  size={40}
                  color={
                    response?.error ? GlobalColors.error : GlobalColors.success
                  }
                />
              </View>
              <Text style={styles.dialogText}>
                {response?.error
                  ? response.error
                  : t('functions.commandSentSuccess')}
              </Text>
            </View>
          </Dialog.Content>
          <Dialog.Actions>
            <Button
              mode="contained"
              onPress={() => setResponseVisible(false)}
              style={[
                styles.dialogButton,
                {
                  backgroundColor: response?.error
                    ? GlobalColors.error
                    : GlobalColors.success,
                },
              ]}
              labelStyle={[styles.dialogButtonLabel, styles.confirmButtonLabel]}
            >
              {t('common.close')}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      {loading && !confirmVisible && (
        <View style={[styles.loadingOverlay, styles.savingOverlay]}>
          <ActivityIndicator size={36} color={UI.care} />
          <Text style={styles.loadingOverlayText}>{t("functions.sendingCommand")}</Text>
        </View>
      )}

        {/* Frequency Picker for Silent Mode - Custom Modal for both iOS and Android */}
{showFrequencyPicker && (
  <Modal
    transparent={true}
    visible={showFrequencyPicker}
    animationType="slide"
    onRequestClose={() => setShowFrequencyPicker(false)}
  >
    <View style={styles.modalOverlay}>
      <TouchableWithoutFeedback
        onPress={() => setShowFrequencyPicker(false)}
      >
        <View style={styles.modalBackdrop} />
      </TouchableWithoutFeedback>
      <View style={styles.frequencyPickerContainer}>
        <View style={styles.frequencyPickerHeader}>
          <Text style={styles.frequencyPickerTitle}>
            Select Frequency
          </Text>
        </View>
        <View style={styles.frequencyOptions}>
          {[1, 2, 3].map((freq) => (
            <TouchableOpacity
              key={freq}
              style={[
                styles.frequencyOption,
                silentSchedules[frequencyPickerConfig.index]
                  ?.frequency === freq.toString() &&
                  styles.selectedFrequencyOption,
              ]}
              onPress={() => {
                handleFrequencyChange(null, freq);
              }}
            >
              <Text
                style={[
                  styles.frequencyOptionText,
                  silentSchedules[frequencyPickerConfig.index]
                    ?.frequency === freq.toString() &&
                    styles.selectedFrequencyOptionText,
                ]}
              >
                {freq}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.frequencyPickerButtons}>
          <Button
            mode="outlined"
            onPress={() => setShowFrequencyPicker(false)}
            style={styles.frequencyPickerButton}
          >
            {t("common.cancel")}
          </Button>
        </View>
      </View>
    </View>
  </Modal>
)}

{showTimePicker && Platform.OS === "android" ? (
  <DateTimePicker
    value={(() => {
      const { type, index, field } = timePickerConfig;
      let dateValue;
      
      if (type === "alarms") dateValue = alarms[index]?.time;
      else if (type === "silentSchedules") {
        dateValue = field === "startTime" 
          ? silentSchedules[index]?.startTime 
          : silentSchedules[index]?.endTime;
      }
      else if (type === "flip") dateValue = flipTimeRange[field];
      else if (type === "power") dateValue = field === "on" ? powerOnTime : powerOffTime;
      else if (type === "sedentaryNoonRest") dateValue = sedentaryNoonRest[field];
      else if (type === "sedentaryEveningRest") dateValue = sedentaryEveningRest[field];
      
      // Ensure we return a valid date
      return dateValue && !isNaN(dateValue.getTime()) ? dateValue : new Date();
    })()}
    mode="time"
    is24Hour={true}
    display="default"
    onChange={(event, selectedTime) => {
      if (event.type === "dismissed") {
        setShowTimePicker(false);
      } else {
        handleTimeChange(event, selectedTime);
      }
    }}
  />
) : (
  showTimePicker && (
    <Modal
      transparent={true}
      visible={showTimePicker}
      animationType="slide"
      onRequestClose={() => setShowTimePicker(false)}
    >
      <View style={styles.modalOverlay}>
        <TouchableWithoutFeedback
          onPress={() => setShowTimePicker(false)}
        >
          <View style={styles.modalBackdrop} />
        </TouchableWithoutFeedback>
        <View style={styles.timePickerContainer}>
          <DateTimePicker
            value={(() => {
              const { type, index, field } = timePickerConfig;
              let dateValue;
              
              if (type === "alarms") dateValue = alarms[index]?.time;
              else if (type === "silentSchedules") {
                dateValue = field === "startTime" 
                  ? silentSchedules[index]?.startTime 
                  : silentSchedules[index]?.endTime;
              }
              else if (type === "flip") dateValue = flipTimeRange[field];
              else if (type === "power") dateValue = field === "on" ? powerOnTime : powerOffTime;
              else if (type === "sedentaryNoonRest") dateValue = sedentaryNoonRest[field];
              else if (type === "sedentaryEveningRest") dateValue = sedentaryEveningRest[field];
              
              // Ensure we return a valid date for iOS
              const validDate = dateValue && !isNaN(dateValue.getTime()) ? dateValue : new Date();
              console.log("iOS DateTimePicker value:", validDate);
              return validDate;
            })()}
            mode="time"
            is24Hour={true}
            display="spinner"
            onChange={handleTimeChange}
            style={styles.iosPicker}
          />
          <View style={styles.timePickerButtons}>
            <Button
              mode="outlined"
              onPress={() => setShowTimePicker(false)}
              style={styles.timePickerButton}
            >
              {t("common.cancel")}
            </Button>
            <Button
              mode="contained"
              onPress={() => {
                // Get the current value from the picker and trigger onChange
                const { type, index, field } = timePickerConfig;
                let currentTime = new Date();

                if (type === "alarms") currentTime = alarms[index]?.time || new Date();
                else if (type === "silentSchedules") {
                  currentTime = field === "startTime" 
                    ? silentSchedules[index]?.startTime 
                    : silentSchedules[index]?.endTime || new Date();
                }
                else if (type === "flip") currentTime = flipTimeRange[field] || new Date();
                else if (type === "power") currentTime = field === "on" ? powerOnTime : powerOffTime || new Date();
                else if (type === "sedentaryNoonRest") currentTime = sedentaryNoonRest[field] || new Date();
                else if (type === "sedentaryEveningRest") currentTime = sedentaryEveningRest[field] || new Date();

                // Ensure we have a valid date
                const validTime = currentTime && !isNaN(currentTime.getTime()) ? currentTime : new Date();
                handleTimeChange(null, validTime);
                setShowTimePicker(false);
              }}
              style={styles.timePickerButton}
            >
              {t("common.done")}
            </Button>
          </View>
        </View>
      </View>
    </Modal>
  )
)}
    </View>
  );
};

const getIconForCommand = (commandCode) => {
  if (commandCode === "fall_sensitivity") {
    return require("../../assets/FunctionsTabImages/1.png");
  }

  const iconMap = {
    sos_number_config: "call",
    central: "admin-panel-settings",
    factory: "refresh",
    location: "location-on",
    poweroff: "power-settings-new",
    find: "search",
    custom_alarm: "alarm",
    wakeup_alarm: "alarm",
    upload_interval_config: "navigation",
    set_phone_book: "people",
    silent_mode_schedule: "school",
    auto_answer_switch: "phone-in-talk",
    set_heart_rate_interval: "timer",
    set_temperature_frequency: "thermostat",
    fall_detection: "warning",
    stranger_call_switch: "phone-lock",
    medication_alarm: "pill",
    sleep_alarm: "bed",
    drink_remind_alarm: "water",
    sedentary_alarm: "chair-rolling",
    dev_message_switch: "message-processing",
    lowbat_sms_config: "battery-low",
    sos_sms_alert_switch: "message-alert",
    step_counting_switch: "walk",
    detach_alert_switch: "alert-decagram",
    power: "power",
    reminder: "alarm-plus",
    set_blood_pressure_frequency: "blood-bag",
    set_oxygen_frequency: "lungs",
    flip: "moon",
  };

  return iconMap[commandCode] || "settings";
};

const styles = StyleSheet.create({
  savingOverlay: {
    backgroundColor: "rgba(247, 248, 250, 0.85)",
  },
  container: { flex: 1, backgroundColor: "white" },
  scrollView: { flex: 1, marginTop: 20, marginBottom: 80, paddingBottom: 100 },
  menuItem: {
    flexDirection: "row",
    backgroundColor: "white",
    padding: 15,
    marginVertical: 5,
    borderRadius: 5,
    marginStart: 15,
    marginEnd: 15,
    minHeight: Platform.OS === 'ios' ? 65 : 55,
    alignItems: "center",
  },
  iconContainer: { width: 32, marginEnd: 16, alignItems: "center" },
  menuText: { 
    fontSize: 16, 
    color: "#333",
    lineHeight: Platform.OS === 'ios' ? 32 : 22,
    includeFontPadding: false,
    textAlignVertical: 'center',
    paddingVertical: Platform.OS === 'ios' ? 6 : 0,
  },
  dialog: { 
  backgroundColor: "white", 
  borderRadius: 24, 
  margin: 20,
  maxHeight: '100%',
},
  dialogTitle: { 
    fontSize: 24, 
    textAlign: "center", 
    marginVertical: 16,
    lineHeight: Platform.OS === 'ios' ? 42 : 32,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 8 : 0,
    textAlignVertical: 'center',
  },
  dialogContent: {
    alignItems: "center",
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  dialogIconContainer: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
  },
  dialogText: {
    fontSize: 16,
    textAlign: "center",
    marginBottom: 24,
    lineHeight: Platform.OS === 'ios' ? 28 : 24,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 4 : 0,
  },
  dialogActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  dialogButton: {
    flex: 1,
    marginHorizontal: 8,
    borderRadius: 12,
    paddingVertical: Platform.OS === 'ios' ? 16 : 12,
    minHeight: Platform.OS === 'ios' ? 50 : 44,
  },
  cancelButton: { borderColor: GlobalColors.mediumGrey },
  confirmButton: { backgroundColor: GlobalColors.primary },
  dialogButtonLabel: { 
    fontSize: 16,
    lineHeight: Platform.OS === 'ios' ? 24 : 20,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 2 : 0,
  },
  confirmButtonLabel: { 
    color: "white",
    lineHeight: Platform.OS === 'ios' ? 24 : 20,
    includeFontPadding: false,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: UI.canvas,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingOverlayText: { 
    color: UI.muted, 
    marginTop: 12, 
    fontSize: 16,
    lineHeight: Platform.OS === 'ios' ? 22 : 20,
    includeFontPadding: false,
    paddingTop: Platform.OS === 'ios' ? 2 : 0,
  },
  inputContainer: { width: "100%", marginTop: 8 },
  input: {
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 14,
    marginVertical: 6,
    fontSize: 16,
  },
  alarmRow: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: 6,
    flexWrap: "wrap",
  },
  alarmInput: { flex: 1, marginEnd: 12, minWidth: 120, minHeight: 10 },
  timeButton: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    minWidth: 100,
  },
  timeText: { 
    fontSize: 16, 
    color: GlobalColors.darkGrey,
    lineHeight: Platform.OS === 'ios' ? 22 : 20,
    includeFontPadding: false,
    paddingTop: Platform.OS === 'ios' ? 2 : 0,
  },
  smallInput: { width: 80, marginHorizontal: 4 },
  addButton: { padding: 10, borderRadius: 20 },
  removeButton: { padding: 10, borderRadius: 20, marginStart: 8 },
  helpText: {
    fontSize: 12,
    color: GlobalColors.mediumGrey,
    marginTop: 8,
    lineHeight: Platform.OS === 'ios' ? 22 : 18,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 2 : 0,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    marginVertical: 10,
    minHeight: Platform.OS === 'ios' ? 44 : 40,
  },
  switchLabel: { 
    fontSize: 16, 
    color: GlobalColors.darkGrey,
    lineHeight: Platform.OS === 'ios' ? 28 : 20,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 4 : 0,
    textAlignVertical: 'center',
  },
  label: { 
    fontSize: 16, 
    color: GlobalColors.darkGrey, 
    marginEnd: 8,
    lineHeight: Platform.OS === 'ios' ? 22 : 20,
    includeFontPadding: false,
    paddingTop: Platform.OS === 'ios' ? 2 : 0,
  },
  errorText: { 
    fontSize: 12, 
    color: GlobalColors.error, 
    marginTop: 4,
    lineHeight: Platform.OS === 'ios' ? 18 : 16,
    includeFontPadding: false,
    paddingTop: Platform.OS === 'ios' ? 1 : 0,
  },
  // Selection Field Styles
  selectionField: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "white",
    padding: 15,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#eee",
  },
  selectionLabel: {
    fontSize: 16,
    color: "#333",
    lineHeight: Platform.OS === 'ios' ? 22 : 20,
    includeFontPadding: false,
    paddingTop: Platform.OS === 'ios' ? 2 : 0,
  },
  selectionValue: {
    flexDirection: "row",
    alignItems: "center",
  },
  selectionPlaceholder: {
    color: "#999",
    marginEnd: 5,
    lineHeight: Platform.OS === 'ios' ? 20 : 18,
    includeFontPadding: false,
  },
  selectionValueText: {
    color: "#333",
    fontWeight: "500",
    lineHeight: Platform.OS === 'ios' ? 20 : 18,
    includeFontPadding: false,
  },
  selectionArrow: {
    color: "#999",
    fontSize: 16,
    lineHeight: Platform.OS === 'ios' ? 22 : 20,
    includeFontPadding: false,
  },

  // Modal Styles
  modalDialog: {
    backgroundColor: "white",
    borderRadius: 16,
    maxHeight: "60%",
  },
  modalTitle: {
    textAlign: "center",
    fontSize: 20,
    fontWeight: "bold",
    marginBottom: 8,
    lineHeight: Platform.OS === 'ios' ? 34 : 28,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 5 : 0,
  },
  modalContent: {
    alignItems: "center",
    paddingHorizontal: 16,
  },
  modalText: {
    fontSize: 16,
    textAlign: "center",
    color: "#666",
    marginBottom: 16,
    lineHeight: Platform.OS === 'ios' ? 28 : 24,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 4 : 0,
  },
  numberSelector: {
    height: 200,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  numberScrollContent: {
    alignItems: "center",
    paddingVertical: 20,
  },
  numberItem: {
    paddingVertical: 8,
    width: 100,
    alignItems: "center",
  },
  numberText: {
    fontSize: 22,
    marginVertical: 5,
    lineHeight: Platform.OS === 'ios' ? 32 : 28,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 3 : 0,
  },
  selectedNumber: {
    fontSize: 26,
    fontWeight: "bold",
    color: GlobalColors.primary,
    lineHeight: Platform.OS === 'ios' ? 36 : 32,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 4 : 0,
  },
  unselectedNumber: {
    fontSize: 20,
    color: "#999",
    lineHeight: Platform.OS === 'ios' ? 28 : 24,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 2 : 0,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  modalButton: {
    flex: 1,
    marginHorizontal: 8,
    borderRadius: 8,
    paddingVertical: 8,
  },
  cancelButton: {
    borderColor: GlobalColors.mediumGrey,
  },
  confirmButton: {
    backgroundColor: GlobalColors.primary,
  },
  modalButtonText: {
    fontSize: 16,
    lineHeight: Platform.OS === 'ios' ? 24 : 20,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 2 : 0,
  },
  confirmButtonText: {
    color: "white",
    lineHeight: Platform.OS === 'ios' ? 24 : 20,
    includeFontPadding: false,
  },
 phoneBookEntryContainer: {
  marginBottom: 20,
  padding: 15,
  backgroundColor: '#f8f9fa',
  borderRadius: 12,
  borderWidth: 1,
  borderColor: GlobalColors.lightGrey,
  // Ensure the container doesn't block touch events
  pointerEvents: 'auto',
},
phoneBookEntryHeader: {
  flexDirection: 'row',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 12,
},
  entryNumber: {
  fontSize: 14,
  fontWeight: 'bold',
  color: GlobalColors.darkGrey,
  lineHeight: Platform.OS === 'ios' ? 20 : 18,
  includeFontPadding: false,
  paddingTop: Platform.OS === 'ios' ? 1 : 0,
},
phoneBookInputRow: {
  flexDirection: 'row',
  justifyContent: 'space-between',
  gap: 12,
},
inputFieldContainer: {
  flex: 1,
},
inputLabel: {
  fontSize: 14,
  fontWeight: 'bold',
  color: 'black',
  marginBottom: 6,
  marginStart: 2,
  textAlign: "left",
  lineHeight: Platform.OS === 'ios' ? 20 : 18,
  includeFontPadding: false,
  paddingTop: Platform.OS === 'ios' ? 1 : 0,
},
phoneBookInput: {
  height: 50,
  paddingHorizontal: 12,
  fontSize: 14,
},
addEntryButton: {
  backgroundColor: '#e8f4fd',
  padding: 15,
  borderRadius: 12,
  borderWidth: 1,
  borderColor: GlobalColors.primary,
  borderStyle: 'dashed',
  marginTop: 10,
  marginBottom: 15,
},
addButtonContent: {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
},
addButtonText: {
  color: GlobalColors.primary,
  fontSize: 16,
  fontWeight: '500',
  lineHeight: Platform.OS === 'ios' ? 22 : 20,
  includeFontPadding: false,
  paddingTop: Platform.OS === 'ios' ? 2 : 0,
},
phoneBookScrollView: {
  width: '100%',
  flex: 1,
  maxHeight: 400, // Set a reasonable max height for scrolling
},
phoneBookScrollContent: {
  paddingBottom: 20,
  flexGrow: 1, // Allow content to grow and enable scrolling
},
  equalWidthContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    width: "100%",
  },
  equalWidthItem: {
    width: "48%",
  },
  functionDisclaimer: {
    fontSize: 13,
    // fontFamily: "Tajawal-Regular",
    color: "gray",
    opacity: 1,
    marginBottom: 20,
    paddingHorizontal: 16,
    textAlign: "center",
    lineHeight: Platform.OS === 'ios' ? 24 : 20,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 3 : 0,
  },
  sosNumbersScrollView: {
    maxHeight: 200,
    width: "100%",
  },
  sosNumbersScrollContent: {
    paddingBottom: 30,
  },
  sosNumberRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
    gap: 10,
  },
  sosNumberButtons: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  // Make sure you have this style for consistent input sizing:
  fixedSizeInput: {
    flex: 1,
    height: 55,
    minHeight: 55,
    maxHeight: 55,
  },
  timePickerContainer: {
    backgroundColor: "white",
    padding: 20,
    borderRadius: 10,
  },
  timePickerButtons: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginTop: 10,
  },
  timePickerButton: {
    padding: 10,
    borderRadius: 5,
  },
  timePickerConfirmButton: {
    backgroundColor: GlobalColors.primary,
  },
  timePickerCancelButton: {
    backgroundColor: GlobalColors.mediumGrey,
  },
  timePickerButtonText: {
    color: "white",
    fontWeight: "bold",
    lineHeight: Platform.OS === 'ios' ? 22 : 20,
    includeFontPadding: false,
    paddingVertical: Platform.OS === 'ios' ? 2 : 0,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  modalBackdrop: {
    flex: 1,
  },
  timePickerContainer: {
    backgroundColor: "white",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: Platform.OS === "ios" ? 20 : 0,
    maxHeight: Platform.OS === "ios" ? 320 : "auto",
  },
  iosPicker: {
    height: 200,
    width: "100%",
  },
  timePickerButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 16,
    gap: 12,
  },
  timePickerButton: {
    minWidth: 80,
  },
  alarmsScrollView: {
    maxHeight: 250, // Fixed height for the scroll area
    width: "100%",
  },
  alarmsScrollContent: {
    paddingBottom: 10,
  },
  alarmContainer: {
    marginBottom: 20,
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: GlobalColors.lightGrey,
  },
inputScrollView: {
  width: "100%",
  maxHeight: 400, // You might want to increase this or remove it
  flexGrow: 1, // Add this
},
inputScrollContent: {
  flexGrow: 1, // This should already be there
},
 frequencyPickerContainer: {
  backgroundColor: "white",
  borderTopLeftRadius: 16,
  borderTopRightRadius: 16,
  padding: 20,
  maxHeight: 300,
  marginHorizontal: Platform.OS === 'ios' ? 0 : 20, // Add some margin on Android
  marginBottom: Platform.OS === 'ios' ? 0 : 50, // Adjust position for Android
},
  frequencyPickerHeader: {
    alignItems: "center",
    marginBottom: 20,
  },
  frequencyPickerTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: GlobalColors.darkGrey,
    lineHeight: Platform.OS === 'ios' ? 26 : 24,
    includeFontPadding: false,
    paddingTop: Platform.OS === 'ios' ? 2 : 0,
  },
  frequencyOptions: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginBottom: 20,
  },
  frequencyOption: {
    paddingVertical: 15,
    paddingHorizontal: 30,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: GlobalColors.lightGrey,
  },
  selectedFrequencyOption: {
    backgroundColor: GlobalColors.primary,
    borderColor: GlobalColors.primary,
  },
  frequencyOptionText: {
    fontSize: 18,
    color: GlobalColors.darkGrey,
    lineHeight: Platform.OS === 'ios' ? 26 : 24,
    includeFontPadding: false,
    paddingTop: Platform.OS === 'ios' ? 2 : 0,
  },
  selectedFrequencyOptionText: {
    color: "white",
    fontWeight: "bold",
    lineHeight: Platform.OS === 'ios' ? 26 : 24,
    includeFontPadding: false,
    paddingTop: Platform.OS === 'ios' ? 2 : 0,
  },
  frequencyPickerButtons: {
    flexDirection: "row",
    justifyContent: "center",
  },
  frequencyPickerButton: {
    minWidth: 100,
  },
  timeLabel: {
    fontSize: 14,
    fontWeight: "bold",
    color: GlobalColors.darkGrey,
    marginBottom: 5,
    marginStart: 2,
    lineHeight: Platform.OS === 'ios' ? 20 : 18,
    includeFontPadding: false,
    paddingTop: Platform.OS === 'ios' ? 1 : 0,
  },

  // ---- Function page form styles (override the older dialog styles above) ----
  inputContainer: { width: "100%" },
  input: {
    height: 52,
    borderWidth: 1.5,
    borderColor: UI.fill,
    backgroundColor: UI.fill,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 0,
    marginVertical: 6,
    fontSize: 16,
    fontFamily: "Tajawal-Medium",
    color: UI.ink,
  },
  fixedSizeInput: { flex: 1, height: 52, minHeight: 52, maxHeight: 52, marginVertical: 0 },
  smallInput: { width: 96, marginHorizontal: 0 },
  label: {
    fontFamily: "Tajawal-Bold",
    fontSize: 14,
    color: UI.inkSoft,
    marginEnd: 8,
    textAlign: "left",
  },
  inputLabel: {
    fontFamily: "Tajawal-Bold",
    fontSize: 13,
    color: UI.muted,
    marginBottom: 2,
    textAlign: "left",
  },
  timeLabel: {
    fontFamily: "Tajawal-Bold",
    fontSize: 13,
    color: UI.muted,
    marginBottom: 6,
    textAlign: "left",
  },
  helpText: {
    marginTop: 10,
    fontFamily: "Tajawal-Regular",
    fontSize: 12.5,
    lineHeight: 18,
    color: UI.muted,
    textAlign: "left",
  },
  errorText: {
    marginTop: 4,
    fontFamily: "Tajawal-Medium",
    fontSize: 12,
    color: UI.danger,
    textAlign: "left",
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 56,
    paddingHorizontal: 14,
    marginVertical: 6,
    borderRadius: 16,
    backgroundColor: UI.canvas,
    gap: 12,
  },
  switchLabel: {
    flexShrink: 1,
    fontFamily: "Tajawal-Bold",
    fontSize: 15,
    color: UI.ink,
    textAlign: "left",
  },
  alarmRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    marginVertical: 6,
    gap: 10,
  },
  alarmContainer: {
    padding: 14,
    marginBottom: 12,
    borderRadius: 18,
    backgroundColor: UI.canvas,
    borderWidth: 1,
    borderColor: UI.line,
  },
  scheduleContainer: {
    padding: 14,
    marginBottom: 12,
    borderRadius: 18,
    backgroundColor: UI.canvas,
    borderWidth: 1,
    borderColor: UI.line,
  },
  timeButton: {
    flex: 1,
    minWidth: 100,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: UI.bg,
    borderColor: UI.line,
  },
  timeText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 17,
    color: UI.ink,
  },
  dayChip: {
    width: 34,
    height: 34,
    marginEnd: 6,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: UI.bg,
    borderWidth: 1.5,
    borderColor: UI.line,
  },
  dayChipActive: {
    backgroundColor: UI.care,
    borderColor: UI.care,
  },
  dayChipText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 13,
    color: UI.inkSoft,
  },
  dayChipTextActive: {
    color: UI.bg,
  },
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minWidth: 44,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 22,
    backgroundColor: UI.careSoft,
  },
  removeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: UI.dangerSoft,
    marginStart: 8,
  },
  addEntryButton: {
    marginTop: 4,
    height: 50,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: UI.care,
    backgroundColor: UI.careSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  addButtonContent: { flexDirection: "row", alignItems: "center", gap: 8 },
  addButtonText: { fontFamily: "Tajawal-Bold", fontSize: 15, color: UI.care },
  sosNumbersScrollView: { width: "100%" },
  sosNumbersScrollContent: { paddingBottom: 4 },
  sosNumberRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  sosNumberButtons: { flexDirection: "row", alignItems: "center", gap: 6 },
  alarmsScrollView: { width: "100%" },
  alarmsScrollContent: { paddingBottom: 4 },
  phoneBookScrollView: { width: "100%" },
  phoneBookScrollContent: { paddingBottom: 4 },
  silentModeScrollView: { width: "100%" },
  silentModeScrollContent: { paddingBottom: 4 },
  phoneBookEntryContainer: {
    padding: 14,
    marginBottom: 12,
    borderRadius: 18,
    backgroundColor: UI.canvas,
    borderWidth: 1,
    borderColor: UI.line,
  },
  phoneBookEntryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
    minHeight: 44,
  },
  entryNumber: { fontFamily: "Tajawal-Bold", fontSize: 14, color: UI.ink },
  phoneBookInputRow: { gap: 8 },
  inputFieldContainer: { width: "100%" },
  phoneBookInput: { marginVertical: 0, backgroundColor: UI.bg, borderColor: UI.line },
  selectionField: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 52,
    paddingHorizontal: 14,
    marginBottom: 8,
    borderRadius: 14,
    backgroundColor: UI.fill,
  },
  selectionLabel: { fontFamily: "Tajawal-Bold", fontSize: 15, color: UI.ink },
  selectionValue: { flexDirection: "row", alignItems: "center" },
  selectionValueText: { fontFamily: "Tajawal-Bold", fontSize: 15, color: UI.care },
  selectionPlaceholder: { fontFamily: "Tajawal-Regular", fontSize: 14, color: UI.faint, marginEnd: 6 },
  selectionArrow: { fontSize: 16, color: UI.faint },
});