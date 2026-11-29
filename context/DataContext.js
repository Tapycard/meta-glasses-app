import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { MiWiAPI, DeviceAPI, getAccessToken, getGeofence, getLocation, deleteGeofenceItem } from "../services/api";
import { translateCommand } from "../reducers/commandTranslations";

const MOCK_HEALTH_DATA = {
  heartRate: "",
  bloodPressureMax: "",
  bloodPressureMin: "",
  bloodOxygen: "",
  temperature: "",
  bpTime: "",
  bloodOxygenTime: "",
  hrTime: "",
};

const DataContext = createContext();

export const DataProvider = ({ children }) => {
  const [deviceImei, setDeviceImei] = useState(null);
  const [healthData, setHealthData] = useState(MOCK_HEALTH_DATA);
  const [geofences, setGeofences] = useState([]);
  const [refreshing, setRefreshing] = useState({
    health: false,
    geofence: false,
  });
  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const [heartRateHistory, setHeartRateHistory] = useState([]);
  const [heartRateHistoryLoading, setHeartRateHistoryLoading] = useState(false);
  const [sleepHistory, setSleepHistory] = useState([]);
  const [sleepHistoryLoading, setSleepHistoryLoading] = useState(false);
  const [respiratoryHistory, setRespiratoryHistory] = useState([]);
  const [respiratoryHistoryLoading, setRespiratoryHistoryLoading] =
    useState(false);
  const [bloodOxygenHistory, setBloodOxygenHistory] = useState([]);
  const [bloodOxygenHistoryLoading, setBloodOxygenHistoryLoading] =
    useState(false);
  const [deviceList, setDeviceList] = useState([]);
  const [deviceListLoading, setDeviceListLoading] = useState(false);
  const [trackHistory, setTrackHistory] = useState([]);
  const [trackHistoryLoading, setTrackHistoryLoading] = useState(false);
  const [deviceData, setDeviceData] = useState(null);
  const [temperatureHistory, setTemperatureHistory] = useState([]);
  const [temperatureHistoryLoading, setTemperatureHistoryLoading] =
    useState(false);
  const [stepsHistory, setStepsHistory] = useState([]);
  const [stepsHistoryLoading, setStepsHistoryLoading] = useState(false);
  const [alarmHistory, setAlarmHistory] = useState([]);
  const [alarmHistoryLoading, setAlarmHistoryLoading] = useState(false);
  const [moodHistory, setMoodHistory] = useState([]);
  const [moodHistoryLoading, setMoodHistoryLoading] = useState(false);
  const [emotionData, setEmotionData] = useState({
    depression: [],
    pressure: [],
    fatigue: [],
    energy: [],
  });
  const [emotionDataLoading, setEmotionDataLoading] = useState(false);
  const [commandList, setCommandList] = useState([]);
  const [commandListLoading, setCommandListLoading] = useState(false);
  const [commandHistory, setCommandHistory] = useState([]);
  const [commandHistoryLoading, setCommandHistoryLoading] = useState(false);

  const updateRefreshingState = (key, value) => {
    setRefreshing((prev) => ({ ...prev, [key]: value }));
  };

  const updateHealthData = (data) => {
    setHealthData(data);
  };

  const updateDeviceData = (data) => {
    setDeviceData(data);
  };

  const fetchDeviceImei = useCallback(async () => {
    try {
      const storedDevice = await AsyncStorage.getItem("defaultDevice");
      console.log("Stored device from AsyncStorage:", storedDevice, "Type:", typeof storedDevice);
      if (storedDevice) {
        const imei = String(storedDevice).trim();
        if (!/^\d+$/.test(imei)) {
          console.warn("Stored deviceImei is not numeric, clearing:", imei);
          await AsyncStorage.removeItem("defaultDevice");
        } else {
          setDeviceImei(imei);
          return imei;
        }
      }
  
      const userData = await DeviceAPI.getMe();
      console.log("Raw userData from DeviceAPI.getMe():", userData);
      if (userData?.devices?.length > 0) {
        let deviceImei = userData.devices[0];
        deviceImei = String(deviceImei).trim().replace(/\D/g, "");
        if (!deviceImei || !/^\d+$/.test(deviceImei)) {
          throw new Error("Fetched deviceImei is not numeric: " + deviceImei);
        }
        console.log("Normalized deviceImei:", deviceImei, "Type:", typeof deviceImei);
        setDeviceImei(deviceImei);
        await AsyncStorage.setItem("defaultDevice", deviceImei);
        console.log("Stored deviceImei to AsyncStorage:", deviceImei);
        return deviceImei;
      }
      console.warn("No devices found in userData");
      return null;
    } catch (error) {
      console.error("Error fetching device IMEI:", error);
      return null;
    }
  }, []);
  const fetchDeviceStatus = useCallback(async (imei) => {
    if (!imei) return;

    try {
      const token = await getAccessToken();
      if (token) {
        updateDeviceData((prev) => ({
          ...prev,
          status: "Online",
          imei: imei,
        }));
        return true;
      }
    } catch (error) {
      updateDeviceData((prev) => ({
        ...prev,
        status: "Offline",
        imei: imei,
      }));
      return false;
    }
  }, []);

  const fetchAllData = useCallback(
    async (currentImei = deviceImei) => {
      if (!currentImei) {
        console.log("No device IMEI available, skipping data fetch");
        setIsInitialLoad(false);
        return;
      }

      setRefreshing({
        health: true,
        geofence: true,
      });

      try {
        // First check device status
        const isOnline = await fetchDeviceStatus(currentImei);

        if (!isOnline) {
          throw new Error("Device is offline");
        }

        // Only fetch other data if device is online
        const healthResponse = await MiWiAPI.health.getLatestHealthInfo(
          currentImei
        );
        if (healthResponse?.Result) {
          updateHealthData({
            heartRate: healthResponse.Result.HeartRate?.toString() || "0",
            bloodPressureMax:
              healthResponse.Result.BloodPressureMax?.toString() || "0",
            bloodPressureMin:
              healthResponse.Result.BloodPressureMin?.toString() || "0",
            bloodOxygen: healthResponse.Result.BloodOxygen?.toString() || "0",
            temperature: healthResponse.Result.Temperature?.toString() || "0",
            bpTime: healthResponse.Result.BpTime || "-",
            bloodOxygenTime: healthResponse.Result.BloodOxygenTime || "-",
            hrTime: healthResponse.Result.HrTime || "-",
          });
        }

        await fetchGeofenceList();
      } catch (error) {
        console.error("Error fetching all data:", error);
      } finally {
        setRefreshing({
          health: false,
          geofence: false,
        });
        setIsInitialLoad(false);
      }
    },
    [deviceImei, fetchDeviceStatus, fetchGeofenceList]
  );

  // Initial setup
  useEffect(() => {
    const initializeData = async () => {
      setIsInitialLoad(true);
      if (!imei) {
        setDeviceImei("860000019574002");
        await AsyncStorage.setItem("defaultDevice", "860000019574002");
      }
      await fetchAllData(imei || "860000019574002");
    };

    initializeData();
  }, [fetchDeviceImei, fetchAllData]);

  const deleteGeofence = async (geofenceId) => {
    try {
      // if (!deviceImei) {
      //   throw new Error("Missing device information");
      // }

      const response = await deleteGeofenceItem(geofenceId)
      
      if (response.status === 200) {
        setGeofences((current) => current.filter((g) => g.id !== geofenceId));
        return true;
      }
      return false;
    } catch (error) {
      console.error("Error deleting geofence:", error);
      throw error;
    }
  };

  const fetchHeartRateHistory = async (beginTime, endTime) => {
    try {
      setHeartRateHistoryLoading(true);

      if (!deviceImei) {
        throw new Error("Missing device information");
      }

      const response = await MiWiAPI.health.getHeartRateByTime(
        deviceImei,
        beginTime,
        endTime
      );

      if (response.Code === 0 && Array.isArray(response.Result)) {
        setHeartRateHistory(response.Result);
        return response.Result;
      }
      return [];
    } catch (error) {
      console.error("Error fetching heart rate history:", error);
      throw error;
    } finally {
      setHeartRateHistoryLoading(false);
    }
  };

  const fetchSleepHistory = async (beginTime, endTime) => {
    try {
      setSleepHistoryLoading(true);

      if (!deviceImei) {
        throw new Error("Missing device information");
      }

      const response = await MiWiAPI.health.getSleepByTime(
        deviceImei,
        beginTime,
        endTime
      );

      if (response.Code === 0 && Array.isArray(response.Result)) {
        setSleepHistory(response.Result);
        return response.Result;
      }
      return [];
    } catch (error) {
      console.error("Error fetching sleep history:", error);
      throw error;
    } finally {
      setSleepHistoryLoading(false);
    }
  };

  const fetchRespiratoryHistory = async (beginTime, endTime) => {
    try {
      setRespiratoryHistoryLoading(true);

      if (!deviceImei) {
        throw new Error("Missing device information");
      }

      const response = await MiWiAPI.health.getRespiratoryRate(
        deviceImei,
        beginTime,
        endTime
      );

      if (response.Code === 0 && Array.isArray(response.Result)) {
        setRespiratoryHistory(response.Result);
        return response.Result;
      }
      return [];
    } catch (error) {
      console.error("Error fetching respiratory history:", error);
      throw error;
    } finally {
      setRespiratoryHistoryLoading(false);
    }
  };

  const fetchBloodOxygenHistory = async (beginTime, endTime) => {
    try {
      setBloodOxygenHistoryLoading(true);

      if (!deviceImei) {
        throw new Error("Missing device information");
      }

      const response = await MiWiAPI.health.getBloodOxygenByTime(
        deviceImei,
        beginTime,
        endTime
      );

      if (response.Code === 0 && Array.isArray(response.Result)) {
        setBloodOxygenHistory(response.Result);
        return response.Result;
      }
      return [];
    } catch (error) {
      console.error("Error fetching blood oxygen history:", error);
      throw error;
    } finally {
      setBloodOxygenHistoryLoading(false);
    }
  };

  const fetchDeviceList = async () => {
    try {
      setDeviceListLoading(true);
      const response = await MiWiAPI.devices.getDeviceList();

      if (response.Code === 0 && Array.isArray(response.Result)) {
        setDeviceList(response.Result);
        return response.Result;
      }
      return [];
    } catch (error) {
      console.error("Error fetching device list:", error);
      throw error;
    } finally {
      setDeviceListLoading(false);
    }
  };

  const fetchTrackHistory = async (id, device_id) => {
    try {
      setTrackHistoryLoading(true);
      const jsonValue = await AsyncStorage.getItem("loginUserData");
      if (jsonValue === null) {
        throw new Error("Missing device information");
      }
      const userData = JSON.parse(jsonValue);
      console.log(userData.data.device.device_id);
      const response = await getLocation(0, "860000019538643");      
      setTrackHistory(response.data);
    } catch (error) {
      console.error("Error fetching track history:", error);
      throw error;
    } finally {
      setTrackHistoryLoading(false);
    }
  };

  const fetchGeofenceList = async () => {
    try {
      setRefreshing((prev) => ({ ...prev, geofence: true }));

      
      const response = await getGeofence('67c4454536b2f5ab6ff259dc')

      if (response.status_code === 200) {
        setGeofences(response.data);        
      }
    } catch (error) {
      console.error("Error fetching geofence list:", error);
    } finally {
      setRefreshing((prev) => ({ ...prev, geofence: false }));
    }
  };

  const fetchTemperatureHistory = async (beginTime, endTime) => {
    try {
      setTemperatureHistoryLoading(true);

      if (!deviceImei) {
        throw new Error("Missing device information");
      }

      const response = await MiWiAPI.health.getTemperatureByTime(
        deviceImei,
        beginTime,
        endTime
      );

      if (response.Code === 0 && Array.isArray(response.Result)) {
        setTemperatureHistory(response.Result);
        return response.Result;
      }
      return [];
    } catch (error) {
      console.error("Error fetching temperature history:", error);
      throw error;
    } finally {
      setTemperatureHistoryLoading(false);
    }
  };

  const fetchStepsHistory = async (beginTime, endTime) => {
    try {
      setStepsHistoryLoading(true);

      if (!deviceImei) {
        throw new Error("Missing device information");
      }

      const response = await MiWiAPI.health.getStepsByTime(
        deviceImei,
        beginTime,
        endTime
      );

      if (response.Code === 0 && response.Result) {
        setStepsHistory(response.Result);
        return response.Result;
      }
      return null;
    } catch (error) {
      console.error("Error fetching steps history:", error);
      throw error;
    } finally {
      setStepsHistoryLoading(false);
    }
  };

  const fetchAlarmHistory = async (beginTime, endTime) => {
    try {
      setAlarmHistoryLoading(true);

      if (!deviceImei) {
        throw new Error("Missing device information");
      }

      const response = await MiWiAPI.devices.getAlarmMessage(
        deviceImei,
        beginTime,
        endTime
      );

      if (response.Code === 0 && Array.isArray(response.Result)) {
        setAlarmHistory(response.Result);
        return response.Result;
      }
      return [];
    } catch (error) {
      console.error("Error fetching alarm history:", error);
      throw error;
    } finally {
      setAlarmHistoryLoading(false);
    }
  };

  const fetchMoodHistory = async (beginTime, endTime) => {
    try {
      setMoodHistoryLoading(true);

      if (!deviceImei) {
        throw new Error("Missing device information");
      }

      // Since there's no actual mood API endpoint, we'll simulate it
      // You can replace this with actual API call when available
      setTimeout(() => {
        const mockMoodData = [
          { Time: new Date(), Mood: 5 },
          { Time: new Date(Date.now() - 24 * 60 * 60 * 1000), Mood: 4 },
          { Time: new Date(Date.now() - 48 * 60 * 60 * 1000), Mood: 3 },
        ];
        setMoodHistory(mockMoodData);
        setMoodHistoryLoading(false);
      }, 1000);
    } catch (error) {
      console.error("Error fetching mood history:", error);
      throw error;
    } finally {
      setMoodHistoryLoading(false);
    }
  };

  const fetchEmotionData = async (beginTime, endTime) => {
    try {
      setEmotionDataLoading(true);

      if (!deviceImei) {
        throw new Error("Missing device information");
      }

      const [depressionRes, pressureRes, fatigueRes, energyRes] =
        await Promise.all([
          MiWiAPI.emotions.getDepression(deviceImei, beginTime, endTime),
          MiWiAPI.emotions.getPressure(deviceImei, beginTime, endTime),
          MiWiAPI.emotions.getFatigue(deviceImei, beginTime, endTime),
          MiWiAPI.emotions.getEnergy(deviceImei, beginTime, endTime),
        ]);

      setEmotionData({
        depression: depressionRes.Result || [],
        pressure: pressureRes.Result || [],
        fatigue: fatigueRes.Result || [],
        energy: energyRes.Result || [],
      });
    } catch (error) {
      console.error("Error fetching emotion data:", error);
      // Set empty arrays if there's an error
      setEmotionData({
        depression: [],
        pressure: [],
        fatigue: [],
        energy: [],
      });
    } finally {
      setEmotionDataLoading(false);
    }
  };

  const fetchCommandList = useCallback(async () => {
    if (!deviceImei) {
      console.log("No device IMEI available, skipping command list fetch");
      return;
    }

    try {
      setCommandListLoading(true);
      const response = await MiWiAPI.commands.getCommandList(deviceImei);

      if (response?.Items?.length > 0) {
        const validCommands = response.Items.filter(
          (cmd) => cmd.Name && cmd.Name.trim() !== ""
        );

        const formattedCommands = validCommands.map((cmd) => ({
          CommandCode: cmd.Code,
          CommandName: translateCommand(cmd.Name),
          CommandContent: cmd.CmdValue || "",
          Description: getCommandDescription(cmd.Code, cmd.Name),
        }));

        setCommandList(formattedCommands);
      } else {
        setCommandList([]);
      }
    } catch (error) {
      console.error("Error fetching command list:", error);
      setCommandList([]);
    } finally {
      setCommandListLoading(false);
    }
  }, [deviceImei]);

  const getCommandDescription = (code, name) => {
    const descriptions = {
      "0010": "Restart the device",
      "0039": "Get immediate location",
      "0048": "Shutdown the device remotely",
      9018: "Make the device ring to help you find it",
      9111: "Measure temperature in real-time",
      9012: "Measure heart rate and blood pressure",
      "0056": "Toggle fall detection protection",
      "0057": "Set device alarm clock",
      2815: "Set heart rate upload interval",
      9113: "Set temperature upload interval",
      9203: "Toggle fall alert switch",
    };

    return descriptions[code] || translateCommand(`Configure ${name}`);
  };

  const sendCommand = useCallback(
    async (commandData) => {
      if (!deviceImei) {
        throw new Error("No device IMEI available");
      }

      try {
        let response;
        // For instant data commands (like location, status)
        if (["0039", "9111", "9012"].includes(commandData.CommandCode)) {
          response = await MiWiAPI.commands.batchSendCommandInstance([
            deviceImei,
          ]);
        }
        // For configuration commands
        else {
          response = await MiWiAPI.commands.batchSendCommand([deviceImei], {
            CommandCode: commandData.CommandCode,
            CommandContent: commandData.CommandContent,
          });
        }

        if (response?.Code === 0) {
          return response.Result;
        }
        throw new Error(response?.Message || "Failed to send command");
      } catch (error) {
        console.error("Error sending command:", error);
        throw error;
      }
    },
    [deviceImei]
  );

  const getCommandValue = async (commandCode) => {
    try {
      setCommandHistoryLoading(true);
      if (!deviceImei) {
        throw new Error("Missing device information");
      }

      const response = await MiWiAPI.commands.getCommandValue(
        deviceImei,
        commandCode
      );
      if (response.Code === 0) {
        setCommandHistory(response.Result);
        return response.Result;
      }
      return null;
    } catch (error) {
      console.error("Error getting command value:", error);
      throw error;
    } finally {
      setCommandHistoryLoading(false);
    }
  };

  const batchSendCommand = async (imeis, commandData) => {
    try {
      const response = await MiWiAPI.commands.batchSendCommand(
        imeis,
        commandData
      );
      if (response.Code === 0) {
        return response.Result;
      }
      throw new Error(response.Message || "Failed to send batch command");
    } catch (error) {
      console.error("Error sending batch command:", error);
      throw error;
    }
  };

  const batchSendCommandInstance = async (imeis) => {
    try {
      const response = await MiWiAPI.commands.batchSendCommandInstance(imeis);
      if (response.Code === 0) {
        return response.Result;
      }
      throw new Error(
        response.Message || "Failed to send batch command instance"
      );
    } catch (error) {
      console.error("Error sending batch command instance:", error);
      throw error;
    }
  };

  const value = {
    deviceImei,
    fetchDeviceImei,
    healthData,
    geofences,
    refreshing,
    isInitialLoad,
    updateRefreshingState,
    updateHealthData,
    deleteGeofence,
    fetchGeofenceList,
    fetchAllData,
    setIsInitialLoad,
    heartRateHistory,
    heartRateHistoryLoading,
    fetchHeartRateHistory,
    sleepHistory,
    sleepHistoryLoading,
    fetchSleepHistory,
    respiratoryHistory,
    respiratoryHistoryLoading,
    fetchRespiratoryHistory,
    bloodOxygenHistory,
    bloodOxygenHistoryLoading,
    fetchBloodOxygenHistory,
    deviceList,
    deviceListLoading,
    fetchDeviceList,
    trackHistory,
    trackHistoryLoading,
    fetchTrackHistory,
    deviceData,
    updateDeviceData,
    temperatureHistory,
    temperatureHistoryLoading,
    fetchTemperatureHistory,
    stepsHistory,
    stepsHistoryLoading,
    fetchStepsHistory,
    alarmHistory,
    alarmHistoryLoading,
    fetchAlarmHistory,
    moodHistory,
    moodHistoryLoading,
    fetchMoodHistory,
    emotionData,
    emotionDataLoading,
    fetchEmotionData,
    commandList,
    commandListLoading,
    commandHistory,
    commandHistoryLoading,
    fetchCommandList,
    sendCommand,
    getCommandValue,
    batchSendCommand,
    batchSendCommandInstance,
  };

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
};

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error("useData must be used within a DataProvider");
  }
  return context;
};
