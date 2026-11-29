import axios from "axios";
import Storage from "../utils/storage";

// export const BASE_URL = "http://40.119.180.55:5000";
// export const BASE_URL = "https://api.tapycard.com";
// export const BASE_URL = "http://74.162.88.167";
export const BASE_URL = "https://testapi.tapycard.com";

if (!__DEV__ && !BASE_URL.startsWith("https://")) {
  // Never send credentials or health data over plain HTTP in production
  throw new Error("BASE_URL must use HTTPS");
}

const REQUEST_TIMEOUT_MS = 20000;

// Endpoints that must never trigger a token refresh / retry
const AUTH_ENDPOINTS = ["/api/login", "/api/refresh", "/api/logout"];

const api = axios.create({
  baseURL: BASE_URL,
  timeout: REQUEST_TIMEOUT_MS,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

// Keep the error shapes screens already expect (response body or message),
// but pass session-expiry errors through so callers can redirect to login
const toApiError = (error) => {
  if (error?.isSessionExpired) return error;
  return error?.response ? error.response.data : error?.message;
};

// Encode a value used as a URL path segment (prevents path manipulation)
const seg = (value) => encodeURIComponent(String(value ?? ""));

const getToken = async () => await Storage.getAccessToken();

const requestNewAccessToken = async () => {
  try {
    const refreshToken = await Storage.getRefreshToken();
    if (!refreshToken) throw new Error("No refresh token available");

    const response = await axios.post(
      `${BASE_URL}/api/refresh`,
      {},
      {
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          Authorization: `Bearer ${refreshToken}`,
        },
      }
    );

    const { access_token, refresh_token: newRefreshToken } =
      response.data?.data || {};
    if (!access_token) throw new Error("No access token in refresh response");

    // Only replace the refresh token when the backend rotates it
    await Storage.setTokens(access_token, newRefreshToken);
    return access_token;
  } catch (error) {
    if (__DEV__) {
      console.warn("Token refresh failed:", error.response?.status || error.message);
    }
    return null;
  }
};

// Single-flight refresh: concurrent 401s share one refresh request
let refreshPromise = null;
const refreshToken = () => {
  if (!refreshPromise) {
    refreshPromise = requestNewAccessToken().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
};

api.interceptors.request.use(
  async (config) => {
    const token = await getToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config || {};
    const isAuthEndpoint = AUTH_ENDPOINTS.some((path) => config.url?.startsWith(path));

    if (error.response?.status === 401 && !config._retry && !isAuthEndpoint) {
      config._retry = true;
      const newToken = await refreshToken();
      if (newToken) {
        config.headers.Authorization = `Bearer ${newToken}`;
        return api(config);
      }

      // Refresh failed: clear credentials and report an expired session
      await Storage.clearTokens();
      const sessionExpiredError = new Error("Session expired. Please log in again.");
      sessionExpiredError.isSessionExpired = true;
      return Promise.reject(sessionExpiredError);
    }

    if (error.code === "ECONNABORTED") {
      error.message = "The server took too long to respond. Please try again.";
    }
    return Promise.reject(error);
  }
);
export const login = async (login, password) => {
  try {
    const response = await api.post("/api/login", { login, password });
    const loginData = response.data.data;
    const { access_token, refresh_token, devices, ...rest } = loginData;
    if (!access_token || !refresh_token) {
      throw new Error("Missing access_token or refresh_token in response");
    }

    await Storage.setTokens(access_token, refresh_token);

    let userData = { ...rest };
    if (Array.isArray(devices) && devices.length > 0) {
      userData.devices = devices;
    } else {
      userData.devices = [
        {
          device_id: "",
          device_name: "Default Watch",
          uid: userData.uid || "",
        },
      ];
    }
    await Storage.setUserData(userData);
    return loginData;
  } catch (error) {
    throw error.response?.data?.msg || error.message || "Login failed";
  }
};
export const getUser = async (userId, searchBy = "") => {
  try {
    const response = await api.get(`/api/users/${seg(userId)}/`, {
      params: { search_by: searchBy },
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const createUser = async (userData) => {
  try {
    const response = await api.post("/api/users/", {
      name: userData.name,
      email: userData.email,
      username: userData.username,
      password: userData.password,
      device: userData.device || { device_id: "", device_name: "" },
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const updateUser = async (userId, updateData) => {
  try {
    const response = await api.patch(`/api/users/${seg(userId)}/`, updateData);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const deleteUser = async (userId) => {
  try {
    const response = await api.delete(`/api/users/${seg(userId)}/`);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const removeUser = async (accessToken) => {
  try {
    const response = await api.delete("/api/remove-account", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    // console.log("Remove User Response:", response.data);
    return response.data;
  } catch (error) {
    // console.error("Remove User Error:", error.response?.data || error.message);
    throw toApiError(error);
  }
};

export const createDevice = async (deviceData) => {
  try {
    const response = await api.post("/api/devices/", deviceData);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};
export const getDevice = async (deviceId, rootUserId) => {
  try {
    const response = await api.get(`/api/devices/a?`, {
      params: { search_by: `device_id=${rootUserId}` },
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};
export const getLocationData = async (deviceId) => {
  try {
    const response = await api.get(`/api/devices/${seg(deviceId)}/`);
    // console.log("response::", response.data);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};
export const updateDevice = async (deviceId, updateData) => {
  try {
    // remove uid if it exists
    const { uid, emergency_contacts, ...restData } = updateData;

    // validate emergency_contacts
    let safeEmergencyContacts = [];
    if (Array.isArray(emergency_contacts)) {
      safeEmergencyContacts = emergency_contacts.filter(
        (contact) => contact?.phone && /^\+?[0-9]+$/.test(contact.phone) // keep only valid numbers with phone field
      );
    }

    const payload = {
      device_id: deviceId,
      ...restData,
      emergency_contacts:
        safeEmergencyContacts.length > 0 ? safeEmergencyContacts : [],
    };

    const response = await api.patch(`/api/devices`, payload);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const deleteDevice = async (deviceId) => {
  try {
    // Pass device_id in the URL parameters
    const response = await api.delete(`/api/devices/${seg(deviceId)}/`);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const createSharedDevice = async (deviceData) => {
  try {
    const response = await api.post("/api/shared/devices/", deviceData);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const getSharedDevice = async () => {
  try {
    const response = await api.get(`/api/shared/devices`);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const updateSharedDevice = async (deviceId, updateData) => {
  try {
    console.log("CONSOLE IS", deviceId);
    const response = await api.patch(`/api/shared/devices`, updateData);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const deleteSharedDevice = async (deviceId) => {
  try {
    const response = await api.delete(`/api/shared/devices/${seg(deviceId)}/`);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};
const getDateRanges = () => {
  const now = new Date();
  const endTime = new Date();
  const day = new Date(now);
  day.setHours(now.getHours() - 24);
  const week = new Date(now);
  week.setDate(now.getDate() - 7);
  const month = new Date(now);
  month.setDate(now.getDate() - 30);
  return [
    { label: "24h", value: "24h", startTime: day, endTime },
    { label: "Week", value: "week", startTime: week, endTime },
    { label: "Month", value: "month", startTime: month, endTime },
  ];
};

export const getTrackHistoryByDevice = async (deviceId, date_from, date_to) => {
  try {
    const response = await api.post("/api/locations", {
      device_id: deviceId,
      date_from,
      date_to,
    });
    return response.data;
  } catch (error) {
    console.error("getTrackHistoryByDevice error:", error.message);
    throw toApiError(error);
  }
};
export const getLocation = async (deviceId, date_from, date_to) => {
  try {
    console.log("Device ID ", deviceId);

    console.log("START DATE IS ", date_from);

    console.log("END DATE IS ", date_to);

    const response = await api.post("/api/locations", {
      device_id: deviceId,
      date_from,
      date_to,
    });
    return response.data;
  } catch (error) {
    console.error("getLocation error:", error.response?.data || error.message);
    throw toApiError(error);
  }
};

export const getMedicalDataByDevice = async (deviceId) => {
  try {
    const response = await api.get(`/api/medical_data/${seg(deviceId)}/`);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const getMedicalDataByCategory = async (
  deviceId,
  category,
  date_from,
  date_to
) => {
  try {
    const response = await api.post("/api/medical_data_by_category", {
      device_id: deviceId,
      category,
      date_from,
      date_to,
    });
    return response.data;
  } catch (error) {
    console.error("getMedicalDataByCategory error:", error.message);
    throw toApiError(error);
  }
};

export const createGeofence = async (geofenceData) => {
  try {
    const response = await api.post("/api/geofence", geofenceData);
    console.log("Create geofence response:", response.data);
    return response.data; // This now returns { data: { ... } }
  } catch (error) {
    const errorData = error.response?.data || error.message;
    console.error("Create geofence error:", errorData);
    throw errorData;
  }
};

export const getGeofence = async (deviceId) => {
  try {
    const response = await api.get(`/api/geofence/list/${seg(deviceId)}`, {
      params: { search_by: `device_id=${deviceId}` },
    });
    console.log("geofence response:", response.data);
    if (typeof response.data === "string") {
      throw new Error("Invalid response format from server");
    }
    if (!response.data || typeof response.data !== "object") {
      throw new Error("No valid geofence data received");
    }

    return {
      status_code: response.status,
      data: response.data.data || response.data.geofences || [],
      message: response.data.message || "Success",
    };
  } catch (error) {
    throw new Error(
      error.response?.data?.message ||
        error.message ||
        "Failed to fetch geofences"
    );
  }
};

export const updateGeofence = async (updateData) => {
  try {
    const response = await api.patch(`/api/geofence`, updateData);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const deleteGeofenceItem = async (geofenceId) => {
  try {
    const response = await api.delete(`/api/geofence`, {
      params: { uid: geofenceId },
    });
    // console.log("Deleting geofence:", response.data);
    return response.data;
  } catch (error) {
    console.error(
      "Error in deleteGeofenceItem:",
      error.response?.data || error.message
    );
    throw toApiError(error);
  }
};

export const sendGenericCommand = async (deviceId, command) => {
  try {
    const response = await api.post("/api/command/", {
      device_id: deviceId,
      command,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};
export const getCommandState = async (command, deviceId) => {
  try {
    const response = await api.get(`/api/command/${seg(command)}/${seg(deviceId)}/`);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};
export const getAutoAnswerSwitchState = async (deviceId) =>
  getCommandState("auto_answer_switch", deviceId);
export const getCallState = async (deviceId) =>
  getCommandState("call", deviceId);
export const getCentralState = async (deviceId) =>
  getCommandState("central", deviceId);
export const getCustomAlarmState = async (deviceId) =>
  getCommandState("custom_alarm", deviceId);
export const getDetachAlertSwitchState = async (deviceId) =>
  getCommandState("detach_alert_switch", deviceId);
export const getDevMessageSwitchState = async (deviceId) =>
  getCommandState("dev_message_switch", deviceId);
export const getDrinkRemindAlarmState = async (deviceId) =>
  getCommandState("drink_remind_alarm", deviceId);
export const getFallDetectionState = async (deviceId) =>
  getCommandState("fall_detection", deviceId);
export const getFallSensState = async (deviceId) =>
  getCommandState("fall_sens", deviceId);
// export const getFlipState = async (deviceId) =>
//   getCommandState("flip", deviceId);
export const getLowBatterySmsConfigState = async (deviceId) =>
  getCommandState("lowbat_sms_config", deviceId);
export const getMedicationAlarmState = async (deviceId) =>
  getCommandState("medication_alarm", deviceId);
// export const getPowerState = async (deviceId) =>
//   getCommandState("power", deviceId);
export const getReminderState = async (deviceId) =>
  getCommandState("reminder", deviceId);
export const getSedentaryAlarmState = async (deviceId) => {
  try {
    const response = await api.get(`/api/command/sedentary_alarm/${seg(deviceId)}/`);
    let sedentaryData = response.data;

    console.log("Raw sedentary alarm API response:", sedentaryData);

    const parseTimeString = (timeStr) => {
      if (!timeStr || timeStr === "00:00" || timeStr.trim() === "") {
        // Return a default time instead of current time
        const defaultTime = new Date();
        defaultTime.setHours(12, 0, 0, 0); // Default to 12:00 PM
        return defaultTime;
      }
      
      try {
        const [hours, minutes] = timeStr.split(":").map(Number);
        const date = new Date();
        date.setHours(hours, minutes, 0, 0);
        return date;
      } catch (error) {
        console.error("Error parsing time string:", timeStr, error);
        const defaultTime = new Date();
        defaultTime.setHours(12, 0, 0, 0);
        return defaultTime;
      }
    };

    const parseRestData = (restData) => {
      console.log("Parsing rest data:", restData);
      
      // If it's a string format like "21:13-22:13-1"
      if (typeof restData === 'string') {
        const [startTime, endTime, enable] = restData.split('-');
        return {
          start: parseTimeString(startTime),
          end: parseTimeString(endTime),
          switch: enable || "0",
        };
      }
      // If it's an object format like {"time_start": "21:13", "time_end": "22:13", "enable": "1"}
      else if (typeof restData === 'object' && restData !== null) {
        return {
          start: parseTimeString(restData.time_start),
          end: parseTimeString(restData.time_end),
          switch: restData.enable || "0",
        };
      }
      // Default fallback
      else {
        const defaultTime = new Date();
        defaultTime.setHours(12, 0, 0, 0);
        return {
          start: defaultTime,
          end: defaultTime,
          switch: "0",
        };
      }
    };

    // Extract the main sedentary_alarm object
    const alarmData = sedentaryData?.sedentary_alarm || sedentaryData;
    
    if (!alarmData) {
      throw new Error("No sedentary alarm data found in response");
    }

    console.log("Processed alarm data:", {
      interval: alarmData.interval,
      enable: alarmData.enable,
      NoonRest: alarmData.NoonRest,
      EveningRest: alarmData.EveningRest
    });

    const result = {
      sedentary_alarm: {
        enable: alarmData.enable || "0",
        interval: alarmData.interval || "0",
        NoonRest: parseRestData(alarmData.NoonRest),
        EveningRest: parseRestData(alarmData.EveningRest),
      },
    };

    console.log("Final parsed result:", JSON.stringify(result, null, 2));
    return result;

  } catch (error) {
    console.error("Error fetching sedentary alarm state:", error);
    // Return meaningful defaults
    const defaultTime = new Date();
    defaultTime.setHours(12, 0, 0, 0);
    
    return {
      sedentary_alarm: {
        enable: "0",
        interval: "0",
        NoonRest: {
          start: new Date(defaultTime),
          end: new Date(defaultTime),
          switch: "0",
        },
        EveningRest: {
          start: new Date(defaultTime),
          end: new Date(defaultTime),
          switch: "0",
        },
      },
    };
  }
};
export const getBloodPressureFrequencyState = async (deviceId) =>
  getCommandState("set_blood_pressure_frequency", deviceId);
export const getHeartRateIntervalState = async (deviceId) =>
  getCommandState("set_heart_rate_interval", deviceId);
export const getOxygenFrequencyState = async (deviceId) =>
  getCommandState("set_oxygen_frequency", deviceId);
export const getPhoneBookState = async (deviceId) =>
  getCommandState("set_phone_book", deviceId);
export const getTemperatureFrequencyState = async (deviceId) =>
  getCommandState("set_temperature_frequency", deviceId);
export const getSilentModeScheduleState = async (deviceId) =>
  getCommandState("silent_mode_schedule", deviceId);
export const getSleepAlarmState = async (deviceId) =>
  getCommandState("sleep_alarm", deviceId);
export const getSosNumberConfigState = async (deviceId) =>
  getCommandState("sos_number_config", deviceId);
export const getSosSmsAlertSwitchState = async (deviceId) =>
  getCommandState("sos_sms_alert_switch", deviceId);
export const getStepCountingSwitchState = async (deviceId) =>
  getCommandState("step_counting_switch", deviceId);
export const getStrangerCallSwitchState = async (deviceId) =>
  getCommandState("stranger_call_switch", deviceId);
export const getUploadIntervalConfigState = async (deviceId) =>
  getCommandState("upload_interval_config", deviceId);
export const getWakeupAlarmState = async (deviceId) =>
  getCommandState("wakeup_alarm", deviceId);

export const setAutoAnswer = async (deviceId, enable) => {
  try {
    const response = await api.post("/api/command/auto_answer_switch", {
      device_id: deviceId,
      enable,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const sendCallCommand = async (deviceId, phone) => {
  try {
    const response = await api.post("/api/command/call", {
      device_id: deviceId,
      phone,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setAdminNumber = async (deviceId, phone) => {
  try {
    const response = await api.post("/api/command/central", {
      device_id: deviceId,
      phone,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setFallSensi = async (deviceId, sensitivityLevel) => {
  try {
    // Validate sensitivity level (1-8)
    if (sensitivityLevel < 1 || sensitivityLevel > 8) {
      throw new Error("Sensitivity level must be between 1 and 8");
    }
    const response = await api.post("/api/command/fall_sens", {
      device_id: deviceId,
      fall_sens_level: sensitivityLevel,
    });
    return response.data;
  } catch (error) {
    console.error("Error setting fall sensitivity:", error);
    throw error;
  }
};

export const setCustomAlarm = async (deviceId, ...alarms) => {
  try {
    const payload = { device_id: deviceId };
    if (
      alarms.length === 1 &&
      typeof alarms[0] === "object" &&
      alarms[0] !== null
    ) {
      Object.assign(payload, alarms[0]);
    } else {
      alarms.forEach((alarm, index) => {
        if (typeof alarm === "string") {
          payload[`alarm${index + 1}`] = alarm;
        }
      });
    }
    const response = await api.post("/api/command/custom_alarm", payload);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setDetachAlert = async (deviceId, enable) => {
  try {
    const response = await api.post("/api/command/detach_alert_switch", {
      device_id: deviceId,
      enable,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};
export const setDevMessage = async (deviceId, enable) => {
  try {
    const response = await api.post("/api/command/dev_message_switch", {
      device_id: deviceId,
      enable,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setDrinkRemindAlarm = async (deviceId, interval, enable) => {
  try {
    const response = await api.post("/api/command/drink_remind_alarm", {
      device_id: deviceId,
      interval,
      enable,
    });
    console.log("interval time:", interval);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const sendFactoryResetCommand = async (deviceId) => {
  try {
    const response = await api.post("/api/command/factory", {
      device_id: deviceId,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};
export const sendResetCommand = async (deviceId) => {
  try {
    const response = await api.post("/api/command/reset", {
      device_id: deviceId,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};
export const setFallDetection = async (deviceId, enable) => {
  try {
    const response = await api.post("/api/command/fall_detection", {
      device_id: deviceId,
      enable,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const sendFindDeviceCommand = async (deviceId) => {
  try {
    const response = await api.post("/api/command/find", {
      device_id: deviceId,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const getFlipState = async (deviceId) => {
  try {
    const response = await api.get(`/api/command/flip/${seg(deviceId)}/`);
    let flipData = response.data;

    // Handle new format: { "flip_time": [{ "time_start": "21:00", "time_end": "00:00" }] }
    if (flipData?.flip_time && Array.isArray(flipData.flip_time) && flipData.flip_time.length > 0) {
      const flipTimeData = flipData.flip_time[0];
      return {
        TimeRange: `${flipTimeData.time_start || "00:00"}-${
          flipTimeData.time_end || "00:00"
        }`,
      };
    }
    
    return {
      TimeRange: "00:00-00:00",
    };
  } catch (error) {
    console.error(
      "Error fetching flip state:",
      error.response?.data || error.message
    );
    return {
      TimeRange: "00:00-00:00",
    };
  }
};

export const setFlipDetection = async (deviceId, timeRange) => {
  try {
    const response = await api.post("/api/command/flip", {
      device_id: deviceId,
      TimeRange: timeRange,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const sendLocationCommand = async (deviceId) => {
  try {
    const response = await api.post("/api/command/location", {
      device_id: deviceId,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setLowBatterySmsConfig = async (deviceId, enable) => {
  try {
    const response = await api.post("/api/command/lowbat_sms_config", {
      device_id: deviceId,
      enable,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setMedicationAlarm = async (deviceId, ...times) => {
  try {
    const payload = { device_id: deviceId };
    if (
      times.length === 1 &&
      typeof times[0] === "object" &&
      times[0] !== null
    ) {
      Object.assign(payload, times[0]);
    } else {
      times.forEach((time, index) => {
        if (typeof time === "string") {
          payload[`time${index + 1}`] = time;
        }
      });
    }
    const response = await api.post("/api/command/medication_alarm", payload);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};
export const setPowerConfig = async (deviceId, enable, onTime, offTime) => {
  try {
    const payload = {
      device_id: deviceId,
      enable,
      on_time: onTime,
      off_time: offTime,
    };
    const response = await api.post("/api/command/power", payload);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const getPowerState = async (deviceId) => {
  try {
    const response = await api.get(`/api/command/power/${seg(deviceId)}/`);

    let powerData = response.data;

    if (powerData?.power_time) {
      return {
        enable: powerData.power_time.enable || "0",
        on_time: powerData.power_time.on_time || "00:00",
        off_time: powerData.power_time.off_time || "00:00",
      };
    }

    if (powerData?.enable || powerData?.on_time || powerData?.off_time) {
      return {
        enable: powerData.enable || "0",
        on_time: powerData.on_time || "00:00",
        off_time: powerData.off_time || "00:00",
      };
    }

    return {
      enable: "0",
      on_time: "00:00",
      off_time: "00:00",
    };
  } catch (error) {
    console.error(
      "Error fetching power state:",
      error.response?.data || error.message
    );

    return {
      enable: "0",
      on_time: "00:00",
      off_time: "00:00",
    };
  }
};

export const sendPowerOffCommand = async (deviceId) => {
  try {
    const response = await api.post("/api/command/poweroff", {
      device_id: deviceId,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setReminderAlarm = async (deviceId, ...alarms) => {
  try {
    const payload = { device_id: deviceId };

    // Handle both array of alarm objects and individual alarm parameters
    const alarmArray = Array.isArray(alarms[0]) ? alarms[0] : alarms;

    alarmArray.forEach((alarm, index) => {
      if (typeof alarm === "string") {
        // Direct string format "HH:mm-1-2"
        payload[`alarm${index + 1}`] = alarm;
      } else if (alarm.time) {
        // Object format { time, switch, frequency }
        const timeStr =
          alarm.time instanceof Date
            ? `${alarm.time.getHours().toString().padStart(2, "0")}:${alarm.time
                .getMinutes()
                .toString()
                .padStart(2, "0")}`
            : alarm.time;
        const switchVal = alarm.switch || "1";
        const freqVal = alarm.frequency || "2";
        payload[`alarm${index + 1}`] = `${timeStr}-${switchVal}-${freqVal}`;
      }
    });

    console.log("Sending reminder alarm payload:", payload);
    const response = await api.post("/api/command/reminder", payload);
    return response.data;
  } catch (error) {
    console.error("Error in setReminderAlarm:", error);
    throw toApiError(error);
  }
};

export const setSedentaryAlarm = async (
  deviceId,
  interval,
  enable,
  noonRest,
  eveningRest
) => {
  try {
    const formatTime = (date) => {
      if (!date || isNaN(date.getTime())) {
        return "00:00"; 
      }
      const hours = date.getHours().toString().padStart(2, "0");
      const minutes = date.getMinutes().toString().padStart(2, "0");
      return `${hours}:${minutes}`;
    };
    
    // When disabling (enable === "0"), preserve the time settings but set enable to 0
    // When enabling (enable === "1"), use the provided time settings
    const noonRestStr = enable === "1" 
      ? `${formatTime(noonRest.start)}-${formatTime(noonRest.end)}-${noonRest.switch}`
      : `${formatTime(noonRest.start)}-${formatTime(noonRest.end)}-0`; // Set enable to 0 but keep times
    
    const eveningRestStr = enable === "1"
      ? `${formatTime(eveningRest.start)}-${formatTime(eveningRest.end)}-${eveningRest.switch}`
      : `${formatTime(eveningRest.start)}-${formatTime(eveningRest.end)}-0`; // Set enable to 0 but keep times
    
    console.log("Sedentary alarm payload:", {
      device_id: deviceId,
      interval: enable === "1" ? interval : "0", // Set interval to 0 when disabled
      enable,
      NoonRest: noonRestStr,
      EveningRest: eveningRestStr,
    });
    
    const response = await api.post("/api/command/sedentary_alarm", {
      device_id: deviceId,
      interval: enable === "1" ? interval : "0", // Only send interval when enabled
      enable,
      NoonRest: noonRestStr,
      EveningRest: eveningRestStr,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setBloodPressureFrequency = async (deviceId, interval) => {
  try {
    const response = await api.post(
      "/api/command/set_blood_pressure_frequency",
      { device_id: deviceId, interval }
    );
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setHeartRateInterval = async (deviceId, interval) => {
  try {
    const response = await api.post("/api/command/set_heart_rate_interval", {
      device_id: deviceId,
      interval,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setOxygenFrequency = async (deviceId, interval) => {
  try {
    const response = await api.post("/api/command/set_oxygen_frequency", {
      device_id: deviceId,
      interval,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setPhoneBook = async (deviceId, phoneList) => {
  try {
    const response = await api.post("/api/command/set_phone_book", {
      device_id: deviceId,
      phone_list: phoneList,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setTemperatureFrequency = async (deviceId, interval) => {
  try {
    const response = await api.post("/api/command/set_temperature_frequency", {
      device_id: deviceId,
      interval,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setSilentModeSchedule = async (deviceId, times) => {
  try {
    const payload = { device_id: deviceId };
    if (typeof times === "string") {
      payload.time1 = times;
    } else if (typeof times === "object" && times !== null) {
      Object.keys(times).forEach((key, index) => {
        payload[`time${index + 1}`] = times[key];
      });
    } else {
      throw new Error("Invalid times input: must be string or object");
    }
    const response = await api.post(
      "/api/command/silent_mode_schedule",
      payload
    );
    return response.data;
  } catch (error) {
    console.error(
      "setSilentModeSchedule error:",
      error.response ? error.response.data : error.message
    );
    throw toApiError(error);
  }
};

export const setSleepAlarm = async (deviceId, alarms) => {
  try {
    const payload = { device_id: deviceId };

    // Accept both array of alarm objects and string/object for backward compatibility
    if (Array.isArray(alarms)) {
      alarms.forEach((alarm, index) => {
        if (typeof alarm === "string") {
          payload[`alarm${index + 1}`] = alarm;
        } else if (alarm.time) {
          const timeStr =
            alarm.time instanceof Date
              ? `${alarm.time
                  .getHours()
                  .toString()
                  .padStart(2, "0")}:${alarm.time
                  .getMinutes()
                  .toString()
                  .padStart(2, "0")}`
              : alarm.time;
          const switchVal = alarm.switch || "1";
          const freqVal = alarm.frequency || "2";
          payload[`alarm${index + 1}`] = `${timeStr}-${switchVal}-${freqVal}`;
        }
      });
    } else if (typeof alarms === "string") {
      payload.alarm1 = alarms;
    } else if (typeof alarms === "object" && alarms !== null) {
      Object.keys(alarms).forEach((key, index) => {
        payload[`alarm${index + 1}`] = alarms[key];
      });
    } else {
      throw new Error("Invalid times input: must be string, object, or array");
    }

    const response = await api.post("/api/command/sleep_alarm", payload);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setSosNumber = async (deviceId, ...phoneNumbers) => {
  try {
    const payload = { device_id: deviceId };
    if (
      phoneNumbers.length === 1 &&
      typeof phoneNumbers[0] === "object" &&
      phoneNumbers[0] !== null
    ) {
      Object.assign(payload, phoneNumbers[0]);
    } else {
      phoneNumbers.forEach((num, index) => {
        if (typeof num === "string" && num.trim()) {
          if (!/^\+?\d{10,15}$/.test(num)) {
            throw new Error(
              `Invalid phone number at position ${index + 1}: ${num}`
            );
          }
          payload[`PhoneNumber${index + 1}`] = num;
        }
      });
    }
    const response = await api.post("/api/command/sos_number_config", payload);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setSosSmsAlertSwitch = async (deviceId, enable) => {
  try {
    const response = await api.post("/api/command/sos_sms_alert_switch", {
      device_id: deviceId,
      enable,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setStepCounting = async (deviceId, enable) => {
  try {
    const response = await api.post("/api/command/step_counting_switch", {
      device_id: deviceId,
      enable,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setStrangerCall = async (deviceId, enable) => {
  try {
    const response = await api.post("/api/command/stranger_call_switch", {
      device_id: deviceId,
      enable,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setUploadInterval = async (deviceId, interval) => {
  try {
    const response = await api.post("/api/command/upload_interval_config", {
      device_id: deviceId,
      interval,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const getVersion = async (deviceId) => {
  try {
    const response = await api.post("/api/command/version", {
      device_id: deviceId,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const setWakeupAlarm = async (deviceId, alarms) => {
  try {
    const payload = { device_id: deviceId };

    if (Array.isArray(alarms)) {
      alarms.forEach((alarm, index) => {
        if (typeof alarm === "string") {
          payload[`alarm${index + 1}`] = alarm;
        } else if (alarm.time) {
          const timeStr =
            alarm.time instanceof Date
              ? `${alarm.time
                  .getHours()
                  .toString()
                  .padStart(2, "0")}:${alarm.time
                  .getMinutes()
                  .toString()
                  .padStart(2, "0")}`
              : alarm.time;
          const switchVal = alarm.switch || "1";
          const freqVal = alarm.frequency || "2";
          payload[`alarm${index + 1}`] = `${timeStr}-${switchVal}-${freqVal}`;
        }
      });
    } else if (typeof alarms === "string") {
      payload.alarm1 = alarms;
    } else if (typeof alarms === "object" && alarms !== null) {
      Object.keys(alarms).forEach((key, index) => {
        payload[`alarm${index + 1}`] = alarms[key];
      });
    } else {
      throw new Error("Invalid alarms input: must be string, object, or array");
    }

    const response = await api.post("/api/command/wakeup_alarm", payload);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const getAlarmDetails = async (deviceId, filterBy = "") => {
  try {
    const response = await api.get(`/api/alarm-datatransfer/${seg(deviceId)}/`, {
      params: { filter_by: filterBy },
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const getActiveCustomAlarms = async (deviceId) => {
  try {
    const response = await api.get(`/api/custom-alarms/active/${seg(deviceId)}/`);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const getAllCustomAlarms = async (
  device_id,
  pagination = { skip: 0, len: 2147483647 }
) => {
  if (!device_id) throw new Error("device_id is required");

  const url = `/api/custom-alarms/all`;

  try {
    const response = await api.post(url, {
      skip: pagination.skip,
      len: pagination.len,
      device_id,
    });

    console.log("Alarm response:", JSON.stringify(response.data, null, 2));

    return response;
  } catch (error) {
    console.error("API call error:", error);
    const safeMessage =
      error?.response?.data?.error || error?.message || "Unknown Error";
    throw new Error(safeMessage);
  }
};

export const createCustomAlarm = async (alarmData) => {
  try {
    const response = await api.post("/api/custom-alarms/new", alarmData);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const updateCustomAlarm = async (alarmId, updateData) => {
  try {
    const response = await api.patch(
      `/api/custom-alarms/${seg(alarmId)}/`,
      updateData
    );
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const deleteCustomAlarm = async (alarmId) => {
  try {
    const response = await api.delete(`/api/custom-alarms/${seg(alarmId)}/`);
    console.log("RESPONSE FOR DELETE CUSTOM ALARM API", response.data);
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const getMedicalVitals = async (deviceId, filterBy = "") => {
  try {
    const response = await api.get(`/api/medical-vitals/${seg(deviceId)}/`, {
      params: { filter_by: filterBy },
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

// Push Notification APIs
export const setPushToken = async (token, fingerPrint) => {
  try {
    const response = await api.post("/api/push/set-token", {
      token,
      fingerPrint,
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};

export const logout = async (fingerprint) => {
  try {
    // Get refresh token for logout API
    const refreshToken = await Storage.getRefreshToken();
    if (!refreshToken) {
      throw new Error("No refresh token available for logout");
    }

    const response = await axios.post(`${BASE_URL}/api/logout`, {
      fingerprint,
    }, {
      timeout: REQUEST_TIMEOUT_MS,
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${refreshToken}`,
      },
    });
    return response.data;
  } catch (error) {
    throw toApiError(error);
  }
};