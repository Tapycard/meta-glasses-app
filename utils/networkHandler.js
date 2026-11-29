// Comprehensive Network Error Handling System
// Handles all network issues globally

import { Platform, Alert } from 'react-native';

// Network status cache
let isOnline = true;

// Simple network check using a lightweight request
export const checkNetworkStatus = async () => {
  try {
    // Try a lightweight request to check connectivity
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);
    
    const response = await fetch('https://www.google.com/favicon.ico', {
      method: 'HEAD',
      mode: 'no-cors',
      signal: controller.signal,
      cache: 'no-store',
    });
    
    clearTimeout(timeoutId);
    isOnline = true;
    return { isOnline: true, type: 'online' };
  } catch (error) {
    // If check fails, assume offline (but allow retries)
    isOnline = false;
    return { isOnline: false, type: 'offline' };
  }
};

// Retry configuration - ULTRA-OPTIMIZED for lightning speed
const RETRY_CONFIG = {
  maxRetries: 1, // Single retry only for critical failures
  baseDelay: 100, // Minimal delay for faster retries
  maxDelay: 1000, // Maximum 1 second delay
  timeout: 25000, // 25 second timeout - balanced for server processing (prevents premature timeouts)
};

// Calculate exponential backoff delay - OPTIMIZED
const getRetryDelay = (attempt) => {
  const delay = Math.min(
    RETRY_CONFIG.baseDelay * Math.pow(2, attempt),
    RETRY_CONFIG.maxDelay
  );
  // Reduced jitter for faster retries
  return delay + Math.random() * 200;
};

// Check if error is retryable
const isRetryableError = (error) => {
  // Network errors
  if (error.message?.includes('Network') || 
      error.message?.includes('network') ||
      error.code === 'NETWORK_ERROR' ||
      error.code === 'ECONNABORTED' ||
      error.code === 'ETIMEDOUT') {
    return true;
  }
  
  // Timeout errors
  if (error.message?.includes('timeout') || 
      error.message?.includes('Timeout')) {
    return true;
  }
  
  // 5xx server errors (retryable)
  const status = error.response?.status || error.status;
  if (status >= 500 && status < 600) {
    return true;
  }
  
  // 408 Request Timeout
  if (status === 408) {
    return true;
  }
  
  // 429 Too Many Requests (rate limiting)
  if (status === 429) {
    return true;
  }
  
  return false;
};

// Create timeout promise
const createTimeoutPromise = (timeoutMs) => {
  return new Promise((_, reject) => {
    setTimeout(() => {
      reject(new Error(`Request timeout after ${timeoutMs}ms`));
    }, timeoutMs);
  });
};

// Enhanced fetch with retry logic
export const fetchWithRetry = async (url, options = {}, retryCount = 0) => {
  // Don't block on network check - let the actual request determine connectivity
  // This prevents false negatives from network check failures
  
  // Use provided signal or create new one
  const providedSignal = options.signal;
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), RETRY_CONFIG.timeout);
  
  // Combine signals if provided
  let finalSignal = timeoutController.signal;
  if (providedSignal) {
    const combinedController = new AbortController();
    // Listen to both signals
    providedSignal.addEventListener('abort', () => combinedController.abort());
    timeoutController.signal.addEventListener('abort', () => combinedController.abort());
    finalSignal = combinedController.signal;
  }
  
  try {
    // OPTIMIZED: Add keep-alive and connection reuse headers for faster requests
    const optimizedOptions = {
      ...options,
      signal: finalSignal,
      headers: {
        ...options.headers,
        'Connection': 'keep-alive',
        'Keep-Alive': 'timeout=30',
      },
    };
    
    const fetchPromise = fetch(url, optimizedOptions);
    
    const response = await Promise.race([
      fetchPromise,
      createTimeoutPromise(RETRY_CONFIG.timeout),
    ]);
    
    clearTimeout(timeoutId);
    
    // Check if response is ok
    if (!response.ok) {
      const error = new Error(`HTTP ${response.status}: ${response.statusText}`);
      error.status = response.status;
      error.response = response;
      
      // Retry on 5xx errors
      if (isRetryableError(error) && retryCount < RETRY_CONFIG.maxRetries) {
        const delay = getRetryDelay(retryCount);
        // Removed console.log for performance
        await new Promise(resolve => setTimeout(resolve, delay));
        // Remove signal from options for retry (create new one)
        const { signal, ...retryOptions } = options;
        return fetchWithRetry(url, retryOptions, retryCount + 1);
      }
      
      throw error;
    }
    
    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    
    // Handle abort/timeout
    if (error.name === 'AbortError' || error.message?.includes('timeout')) {
      const timeoutError = new Error('Request timeout. Please check your internet connection.');
      timeoutError.isTimeout = true;
      
      if (retryCount < RETRY_CONFIG.maxRetries) {
        const delay = getRetryDelay(retryCount);
        // Removed console.log for performance
        await new Promise(resolve => setTimeout(resolve, delay));
        // Remove signal from options for retry (create new one)
        const { signal, ...retryOptions } = options;
        return fetchWithRetry(url, retryOptions, retryCount + 1);
      }
      
      throw timeoutError;
    }
    
    // Retry on network errors
    if (isRetryableError(error) && retryCount < RETRY_CONFIG.maxRetries) {
      const delay = getRetryDelay(retryCount);
      // Removed console.log for performance
      await new Promise(resolve => setTimeout(resolve, delay));
      // Remove signal from options for retry (create new one)
      const { signal, ...retryOptions } = options;
      return fetchWithRetry(url, retryOptions, retryCount + 1);
    }
    
    // Final error handling
    if (error.message?.includes('Network') || error.message?.includes('network')) {
      throw new Error('Network error. Please check your internet connection and try again.');
    }
    
    throw error;
  }
};

// Enhanced error handler with user-friendly messages
export const handleNetworkError = (error, customMessage = null) => {
  // Removed console.error for performance - only log in development
  if (__DEV__) {
    console.error('Network error:', error);
  }
  
  // Check network status
  if (!isOnline) {
    return {
      message: 'No internet connection. Please check your network settings.',
      type: 'offline',
      retryable: true,
    };
  }
  
  // Custom message
  if (customMessage) {
    return {
      message: customMessage,
      type: 'custom',
      retryable: false,
    };
  }
  
  // Timeout errors
  if (error.isTimeout || error.message?.includes('timeout')) {
    return {
      message: 'Request timeout. The server is taking too long to respond. Please try again.',
      type: 'timeout',
      retryable: true,
    };
  }
  
  // Network errors
  if (error.message?.includes('Network') || 
      error.message?.includes('network') ||
      error.code === 'NETWORK_ERROR') {
    return {
      message: 'Network error. Please check your internet connection and try again.',
      type: 'network',
      retryable: true,
    };
  }
  
  // HTTP errors
  const status = error.response?.status || error.status;
  if (status) {
    switch (status) {
      case 400:
        return {
          message: 'Invalid request. Please check your input and try again.',
          type: 'bad_request',
          retryable: false,
        };
      case 401:
        return {
          message: 'Authentication failed. Please log in again.',
          type: 'unauthorized',
          retryable: false,
        };
      case 403:
        return {
          message: 'Access denied. You don\'t have permission to perform this action.',
          type: 'forbidden',
          retryable: false,
        };
      case 404:
        return {
          message: 'Resource not found. Please check your request.',
          type: 'not_found',
          retryable: false,
        };
      case 408:
        return {
          message: 'Request timeout. Please try again.',
          type: 'timeout',
          retryable: true,
        };
      case 429:
        return {
          message: 'Too many requests. Please wait a moment and try again.',
          type: 'rate_limit',
          retryable: true,
        };
      case 500:
      case 502:
      case 503:
      case 504:
        return {
          message: 'Server error. Our servers are experiencing issues. Please try again later.',
          type: 'server_error',
          retryable: true,
        };
      default:
        return {
          message: `Server error (${status}). Please try again.`,
          type: 'http_error',
          retryable: status >= 500,
        };
    }
  }
  
  // Unknown errors
  return {
    message: error.message || 'An unexpected error occurred. Please try again.',
    type: 'unknown',
    retryable: true,
  };
};

// Show user-friendly error alert
export const showNetworkError = (error, customMessage = null) => {
  const errorInfo = handleNetworkError(error, customMessage);
  
  Alert.alert(
    'Connection Error',
    errorInfo.message,
    [
      {
        text: 'OK',
        style: 'default',
      },
      ...(errorInfo.retryable
        ? [
            {
              text: 'Retry',
              onPress: () => {
                // Retry logic can be handled by caller
              },
            },
          ]
        : []),
    ]
  );
  
  return errorInfo;
};

// Check if device is online
export const isDeviceOnline = () => isOnline;

// Get network type (simplified)
export const getNetworkType = () => isOnline ? 'online' : 'offline';

