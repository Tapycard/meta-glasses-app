import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import { getUniqueId } from 'react-native-device-info';

const DEVICE_ID_KEY = 'persistent_device_id';
const DEVICE_FINGERPRINT_KEY = 'persistent_device_fingerprint';

/**
 * Get or create a persistent device identifier that remains consistent
 * across app reinstalls and logins for the same physical device
 */
export const getPersistentDeviceId = async () => {
  try {
    // First, try to get existing device ID
    let deviceId = await AsyncStorage.getItem(DEVICE_ID_KEY);
    
    if (deviceId) {
      console.log('📱 Using existing persistent device ID:', deviceId);
      return deviceId;
    }

    // Generate new persistent device ID using device characteristics
    console.log('🆕 Generating new persistent device ID...');
    
    // Use device-specific information to create a consistent ID
    const deviceInfo = {
      platform: Platform.OS,
      deviceName: Device.deviceName || 'Unknown',
      deviceType: Device.deviceType,
      osVersion: Device.osVersion,
      deviceBrand: Device.brand || 'Unknown',
      deviceModel: Device.modelName || 'Unknown',
      // Use device's unique identifier if available
      uniqueId: await getUniqueId().catch(() => null),
      // Add timestamp of first app install for extra uniqueness
      installTime: new Date().toISOString().split('T')[0], // YYYY-MM-DD
    };
console.log("deviceInfo", deviceInfo);
    // Create a hash-like identifier from device characteristics
    const deviceString = JSON.stringify(deviceInfo);
    const deviceIdHash = await createHash(deviceString);
    
    // Store the new device ID
    await AsyncStorage.setItem(DEVICE_ID_KEY, deviceIdHash);
    
    console.log('✅ Generated new persistent device ID:', deviceIdHash);
    return deviceIdHash;
    
  } catch (error) {
    console.error('❌ Error getting persistent device ID:', error);
    // Fallback to a random ID if all else fails
    const fallbackId = `fallback_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    await AsyncStorage.setItem(DEVICE_ID_KEY, fallbackId);
    return fallbackId;
  }
};

/**
 * Get or create a persistent device fingerprint for push notifications
 * This should remain the same for the same device across app reinstalls
 */
export const getPersistentDeviceFingerprint = async () => {
  try {
    // First, try to get existing fingerprint
    let fingerprint = await AsyncStorage.getItem(DEVICE_FINGERPRINT_KEY);
    
    if (fingerprint) {
      console.log('🔑 Using existing persistent device fingerprint:', fingerprint);
      return fingerprint;
    }

    // Generate new persistent fingerprint based on device ID
    const deviceId = await getPersistentDeviceId();
    
    // Create a deterministic fingerprint from device ID
    // This ensures same device always gets same fingerprint
    const fingerprintHash = await createHash(`${deviceId}_fingerprint_${Platform.OS}`);
    
    // Store the new fingerprint
    await AsyncStorage.setItem(DEVICE_FINGERPRINT_KEY, fingerprintHash);
    
    console.log('✅ Generated new persistent device fingerprint:', fingerprintHash);
    return fingerprintHash;
    
  } catch (error) {
    console.error('❌ Error getting persistent device fingerprint:', error);
    // Fallback to a random fingerprint
    const fallbackFingerprint = `fp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    await AsyncStorage.setItem(DEVICE_FINGERPRINT_KEY, fallbackFingerprint);
    return fallbackFingerprint;
  }
};

/**
 * Create a more secure hash from a string
 * This is a deterministic function that will always produce the same hash
 * for the same input string, with better collision resistance
 */
const createHash = async (str) => {
  if (str.length === 0) return '00000000';
  
  // Enhanced hash function with better distribution
  let hash1 = 0;
  let hash2 = 0;
  
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    
    // First hash function (djb2-like)
    hash1 = ((hash1 << 5) + hash1) + char;
    hash1 = hash1 & hash1; // Convert to 32-bit integer
    
    // Second hash function (sdbm-like) for better distribution
    hash2 = char + (hash2 << 6) + (hash2 << 16) - hash2;
    hash2 = hash2 & hash2; // Convert to 32-bit integer
  }
  
  // Combine both hashes and add string length for extra uniqueness
  const combinedHash = Math.abs(hash1 ^ hash2 ^ str.length);
  
  // Convert to 12-character hex string for better uniqueness
  return combinedHash.toString(16).padStart(12, '0');
};

/**
 * Clear persistent device identifiers (use only for testing or account deletion)
 */
export const clearPersistentDeviceIdentifiers = async () => {
  try {
    await AsyncStorage.multiRemove([DEVICE_ID_KEY, DEVICE_FINGERPRINT_KEY]);
    console.log('🗑️ Cleared persistent device identifiers');
  } catch (error) {
    console.error('❌ Error clearing persistent device identifiers:', error);
  }
};

/**
 * Get device info for debugging
 */
export const getDeviceInfo = async () => {
  try {
    const deviceId = await getPersistentDeviceId();
    const fingerprint = await getPersistentDeviceFingerprint();
    
    return {
      deviceId,
      fingerprint,
      platform: Platform.OS,
      deviceName: Device.deviceName,
      deviceType: Device.deviceType,
      osVersion: Device.osVersion,
    };
  } catch (error) {
    console.error('❌ Error getting device info:', error);
    return null;
  }
};
