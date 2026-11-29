import AsyncStorage from "@react-native-async-storage/async-storage";
import EncryptedStorage from "react-native-encrypted-storage";

// Auth tokens are kept in the OS keystore (Android Keystore / iOS Keychain)
// instead of plain-text AsyncStorage.
const SECURE_KEYS = new Set(["access_token", "refresh_token"]);

const serialize = (value) =>
  typeof value === "string" ? value : JSON.stringify(value);

const parse = (value) => {
  if (value === null || value === undefined) return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

const secure = {
  async get(key) {
    try {
      const value = await EncryptedStorage.getItem(key);
      if (value !== null && value !== undefined) return value;
    } catch (error) {
      console.warn(`Secure storage read failed for ${key}`);
    }

    // One-time migration: move a token saved by older app versions out of AsyncStorage
    const legacy = await AsyncStorage.getItem(key);
    if (legacy !== null) {
      try {
        await EncryptedStorage.setItem(key, legacy);
        await AsyncStorage.removeItem(key);
      } catch {
        // Keep the legacy value if the secure store is unavailable
      }
    }
    return legacy;
  },

  async set(key, value) {
    try {
      await EncryptedStorage.setItem(key, value);
      await AsyncStorage.removeItem(key);
    } catch (error) {
      console.warn(`Secure storage write failed for ${key}, using fallback`);
      await AsyncStorage.setItem(key, value);
    }
  },

  async remove(key) {
    await Promise.all([
      EncryptedStorage.removeItem(key).catch(() => {}),
      AsyncStorage.removeItem(key),
    ]);
  },
};

const Storage = {
  async setItem(key, value) {
    try {
      if (value === null || value === undefined) {
        await this.removeItem(key);
        return;
      }
      if (SECURE_KEYS.has(key)) {
        await secure.set(key, serialize(value));
        return;
      }
      await AsyncStorage.setItem(key, serialize(value));
    } catch (error) {
      console.error(`Error setting ${key} in storage:`, error);
      throw error;
    }
  },

  async getItem(key) {
    try {
      const value = SECURE_KEYS.has(key)
        ? await secure.get(key)
        : await AsyncStorage.getItem(key);
      return parse(value);
    } catch (error) {
      console.error(`Error getting ${key} from storage:`, error);
      throw error;
    }
  },

  async removeItem(key) {
    try {
      if (SECURE_KEYS.has(key)) {
        await secure.remove(key);
        return;
      }
      await AsyncStorage.removeItem(key);
    } catch (error) {
      console.error(`Error removing ${key} from storage:`, error);
      throw error;
    }
  },

  async clear() {
    try {
      await Promise.all([
        AsyncStorage.clear(),
        EncryptedStorage.clear().catch(() => {}),
      ]);
    } catch (error) {
      console.error("Error clearing storage:", error);
      throw error;
    }
  },

  async setTokens(accessToken, refreshToken) {
    await Promise.all([
      accessToken ? this.setItem("access_token", accessToken) : Promise.resolve(),
      refreshToken ? this.setItem("refresh_token", refreshToken) : Promise.resolve(),
    ]);
  },

  async getAccessToken() {
    return this.getItem("access_token");
  },

  async getRefreshToken() {
    return this.getItem("refresh_token");
  },

  async clearTokens() {
    await Promise.all([
      this.removeItem("access_token"),
      this.removeItem("refresh_token"),
    ]);
  },

  async setUserData(userData) {
    await this.setItem("loginUserData", userData);
  },

  async getUserData() {
    return this.getItem("loginUserData");
  },

  async setDefaultDevice(deviceId) {
    await this.setItem("defaultDevice", deviceId);
  },

  async getDefaultDevice() {
    return this.getItem("defaultDevice");
  },

  async setDeviceId(deviceId) {
    await this.setItem("deviceId", deviceId);
  },

  async getDeviceId() {
    return this.getItem("deviceId");
  },

  async clearUserData() {
    await this.removeItem("loginUserData");
    await this.clearTokens();
  },

  async clearDeviceId() {
    await this.removeItem("deviceId");
    await this.removeItem("defaultDevice");
    await this.removeItem("selectedDevice");
  },

  async getSubscriptionStatus() {
    return this.getItem("subscription_status");
  },

  async setSubscriptionStatus(status) {
    await this.setItem("subscription_status", status);
  },
};

export default Storage;
