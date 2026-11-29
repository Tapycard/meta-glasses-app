import Storage from './storage';

class SessionManager {
  constructor() {
    this.logoutCallback = null;
  }

  // Set callback to handle logout (navigation)
  setLogoutCallback(callback) {
    this.logoutCallback = callback;
  }

  // Handle session expiry
  async handleSessionExpiry() {
    console.log('🔐 Session expired - clearing user data and logging out');
    try {
      // Clear all user data
      await Storage.clearUserData();
      await Storage.clearDeviceId();
      await Storage.setDefaultDevice(null);
      
      // Call logout callback if set
      if (this.logoutCallback) {
        this.logoutCallback();
      }
      
      console.log('✅ Session cleanup completed');
    } catch (error) {
      console.error('❌ Error during session cleanup:', error);
    }
  }

  // Check if user has valid session
  async hasValidSession() {
    try {
      const token = await Storage.getItem('access_token');
      const refreshToken = await Storage.getItem('refresh_token');
      return !!(token && refreshToken);
    } catch (error) {
      console.error('Error checking session validity:', error);
      return false;
    }
  }

  // Clear session data
  async clearSession() {
    try {
      await Storage.clearUserData();
      await Storage.clearDeviceId();
      await Storage.setDefaultDevice(null);
      console.log('Session cleared successfully');
    } catch (error) {
      console.error('Error clearing session:', error);
    }
  }
}

// Create singleton instance
const sessionManager = new SessionManager();

export default sessionManager;
