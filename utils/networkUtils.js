import { BASE_URL } from '../services/api';

class NetworkUtils {
  constructor() {
    this.isOnline = true;
    this.lastErrorTime = 0;
    this.errorCount = 0;
    this.maxErrors = 3;
    this.errorCooldown = 30000; // 30 seconds
    this.listeners = [];
    this.retryAttempts = new Map(); // Track retry attempts per API endpoint
    this.maxRetries = 3;
    this.retryDelay = 1000; // Start with 1 second
    this.connectionCheckInterval = null;
  }

  // Initialize network monitoring using simple ping
  init() {
    // Start periodic connection checking
    this.startConnectionMonitoring();
  }

  // Check network connectivity by making a simple request
  async checkConnectivity() {
    try {
      // Use a simple HEAD request to check connectivity
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000); // 5 second timeout
      
      const response = await fetch(`${BASE_URL}api/health`, {
        method: 'HEAD',
        signal: controller.signal,
      });
      
      clearTimeout(timeoutId);
      return response.ok;
    } catch (error) {
      console.log('Network connectivity check failed:', error.message);
      return false;
    }
  }

  // Start monitoring network connectivity
  startConnectionMonitoring() {
    // Check connectivity every 30 seconds
    this.connectionCheckInterval = setInterval(async () => {
      const wasOffline = !this.isOnline;
      this.isOnline = await this.checkConnectivity();
      
      if (wasOffline && this.isOnline) {
        console.log('Network connection restored');
        this.notifyListeners('online');
        this.resetErrorCount();
      } else if (!wasOffline && !this.isOnline) {
        console.log('Network connection lost');
        this.notifyListeners('offline');
      }
    }, 30000);

    // Initial check
    this.checkConnectivity().then(isOnline => {
      this.isOnline = isOnline;
    });
  }

  // Stop monitoring
  stopMonitoring() {
    if (this.connectionCheckInterval) {
      clearInterval(this.connectionCheckInterval);
      this.connectionCheckInterval = null;
    }
  }

  // Check if device is currently online
  isDeviceOnline() {
    return this.isOnline;
  }

  // Add listener for network state changes
  addListener(callback) {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter(listener => listener !== callback);
    };
  }

  // Notify all listeners
  notifyListeners(event) {
    this.listeners.forEach(listener => {
      try {
        listener(event);
      } catch (error) {
        console.error('Error in network listener:', error);
      }
    });
  }

  // Check if we should show error (throttling mechanism)
  shouldShowError() {
    const now = Date.now();
    
    // If we've exceeded max errors, check cooldown
    if (this.errorCount >= this.maxErrors) {
      if (now - this.lastErrorTime < this.errorCooldown) {
        return false; // Still in cooldown period
      } else {
        this.resetErrorCount(); // Reset after cooldown
      }
    }

    this.errorCount++;
    this.lastErrorTime = now;
    return true;
  }

  // Reset error count (called when network is restored)
  resetErrorCount() {
    this.errorCount = 0;
    this.lastErrorTime = 0;
    this.retryAttempts.clear();
  }

  // Get retry delay with exponential backoff
  getRetryDelay(apiEndpoint) {
    const attempts = this.retryAttempts.get(apiEndpoint) || 0;
    return Math.min(this.retryDelay * Math.pow(2, attempts), 30000); // Max 30 seconds
  }

  // Increment retry attempts for an endpoint
  incrementRetryAttempts(apiEndpoint) {
    const current = this.retryAttempts.get(apiEndpoint) || 0;
    this.retryAttempts.set(apiEndpoint, current + 1);
  }

  // Reset retry attempts for an endpoint (on success)
  resetRetryAttempts(apiEndpoint) {
    this.retryAttempts.delete(apiEndpoint);
  }

  // Check if we should retry based on error type and attempts
  shouldRetry(error, apiEndpoint) {
    // Don't retry if offline
    if (!this.isOnline) {
      return false;
    }

    // Don't retry if max attempts reached
    const attempts = this.retryAttempts.get(apiEndpoint) || 0;
    if (attempts >= this.maxRetries) {
      return false;
    }

    // Don't retry for certain error types
    if (error.response?.status === 401 || error.response?.status === 403) {
      return false; // Authentication errors shouldn't be retried
    }

    if (error.response?.status >= 400 && error.response?.status < 500) {
      return false; // Client errors shouldn't be retried
    }

    return true;
  }

  // Get user-friendly error message
  getErrorMessage(error) {
    if (!this.isOnline) {
      return 'No internet connection. Please check your network and try again.';
    }

    if (error.response?.status === 401) {
      return 'Your session has expired. Please log in again.';
    }

    if (error.response?.status === 403) {
      return 'Access denied. You may have been logged out from another device.';
    }

    if (error.response?.status >= 500) {
      return 'Server error. Please try again later.';
    }

    if (error.code === 'NETWORK_ERROR' || error.message?.includes('Network Error')) {
      return 'Network error. Please check your connection.';
    }

    return 'Something went wrong. Please try again.';
  }

  // Enhanced API call wrapper with retry logic
  async apiCallWithRetry(apiFunction, apiEndpoint, ...args) {
    const maxAttempts = this.maxRetries + 1; // +1 for initial attempt
    
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const result = await apiFunction(...args);
        this.resetRetryAttempts(apiEndpoint);
        return result;
      } catch (error) {
        console.error(`API call attempt ${attempt} failed for ${apiEndpoint}:`, error);

        // If it's the last attempt or we shouldn't retry, throw the error
        if (attempt === maxAttempts || !this.shouldRetry(error, apiEndpoint)) {
          this.incrementRetryAttempts(apiEndpoint);
          throw error;
        }

        // Wait before retrying
        const delay = this.getRetryDelay(apiEndpoint);
        console.log(`Retrying ${apiEndpoint} in ${delay}ms (attempt ${attempt + 1})`);
        await new Promise(resolve => setTimeout(resolve, delay));
        this.incrementRetryAttempts(apiEndpoint);
      }
    }
  }
}

// Create singleton instance
const networkUtils = new NetworkUtils();

export default networkUtils;
