// Medical API Service for Chatbot
// Extended to match original chatbot capabilities

import * as FileSystem from 'expo-file-system';
import { API_CONFIG, getPdfToImagesUrl, getAzureDocumentIntelligenceUrl } from '../config/api';
import { fetchWithRetry, handleNetworkError } from '../utils/networkHandler';

const BASE_URL = API_CONFIG.BASE_URL;

class MedicalAPI {
  constructor() {
    this.baseURL = BASE_URL;
  }

  async makeRequest(endpoint, options = {}) {
    const url = `${this.baseURL}${endpoint}`;
    console.log(`MedicalAPI: Making request to ${url}`);

    try {
      // Use fetchWithRetry for automatic retry logic
      const response = await fetchWithRetry(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...options.headers,
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        const error = new Error(`API Error: ${response.status} ${response.statusText} - ${errorText}`);
        error.status = response.status;
        error.response = response;
        throw error;
      }

      const data = await response.json();
      return data;
    } catch (error) {
      console.error(`MedicalAPI: Request failed for ${endpoint}:`, error);
      // Convert to user-friendly error
      const networkError = handleNetworkError(error);
      const friendlyError = new Error(networkError.message);
      friendlyError.originalError = error;
      friendlyError.isNetworkError = networkError.type === 'network' || networkError.type === 'timeout';
      throw friendlyError;
    }
  }

  async chatWithText(message) {
    return this.makeRequest(API_CONFIG.ENDPOINTS.CHAT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message }),
    });
  }

  async chatWithPDF(file, question) {
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      type: file.type || 'application/pdf',
      name: file.name || 'document.pdf',
    });
    if (question) {
      formData.append('question', question);
    }

    return this.makeRequest(API_CONFIG.ENDPOINTS.CHAT, {
      method: 'POST',
      body: formData,
    });
  }

  async analyzeImage(file, prompt) {
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      type: file.type || 'image/jpeg',
      name: file.name || 'image.jpg',
    });
    if (prompt) {
      formData.append('prompt', prompt);
    }

    return this.makeRequest(API_CONFIG.ENDPOINTS.IMAGE_ANALYZE, {
      method: 'POST',
      body: formData,
    });
  }

  async convertPdfToImages(pdfFile) {
    try {
      console.log('MedicalAPI: Converting PDF to images...');
      if (!pdfFile?.uri) {
        throw new Error('Invalid PDF file payload');
      }

      const fileInfo = await FileSystem.getInfoAsync(pdfFile.uri);
      if (fileInfo.exists && fileInfo.size > API_CONFIG.MAX_FILE_SIZE) {
        throw new Error('Document exceeds 10MB size limit.');
      }

      const formData = new FormData();
      formData.append('pdf', {
        uri: pdfFile.uri,
        type: pdfFile.type || 'application/pdf',
        name: pdfFile.name || 'document.pdf',
      });

      const response = await fetch(getPdfToImagesUrl(), {
        method: 'POST',
        body: formData,
        headers: {
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`PDF-to-Images API Error: ${response.status} - ${errorText}`);
      }

      const data = await response.json();

      if (data && Array.isArray(data.images)) {
        return data;
      }

      if (Array.isArray(data)) {
        return {
          success: true,
          images: data.map((item, index) => ({
            page: index + 1,
            data: item,
            contentType: 'text/html',
          })),
        };
      }

      if (data && data.success) {
        return data;
      }

      throw new Error('Unexpected PDF-to-Images response format.');
    } catch (error) {
      console.error('MedicalAPI: PDF-to-Images conversion failed:', error);
      throw error;
    }
  }

  async analyzePdfWithAzure(pdfFile) {
    try {
      console.log('MedicalAPI: Analyzing PDF with Azure Document Intelligence...');

      if (!pdfFile?.uri) {
        throw new Error('Invalid PDF file payload');
      }

      const fileInfo = await FileSystem.getInfoAsync(pdfFile.uri);
      if (!fileInfo.exists) {
        throw new Error('PDF file not found on device');
      }

      if (fileInfo.size && fileInfo.size > API_CONFIG.MAX_FILE_SIZE) {
        throw new Error('Document exceeds 10MB size limit.');
      }

      const base64Data = await FileSystem.readAsStringAsync(pdfFile.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const azureUrl = getAzureDocumentIntelligenceUrl();

      const response = await fetch(azureUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Ocp-Apim-Subscription-Key': API_CONFIG.AZURE_DOCUMENT_INTELLIGENCE.KEY,
        },
        body: JSON.stringify({
          base64Source: base64Data,
        }),
      });

      if (response.status === 202) {
        const operationLocation = response.headers.get('operation-location');
        if (!operationLocation) {
          throw new Error('Azure response missing operation-location header');
        }
        const result = await this.pollAzureResults(operationLocation);
        return this.formatAzureResult(result);
      }

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Azure API Error: ${response.status} - ${errorText}`);
      }

      const data = await response.json();
      return this.formatAzureResult(data);
    } catch (error) {
      console.error('MedicalAPI: analyzePdfWithAzure failed:', error);
      throw error;
    }
  }

  async pollAzureResults(operationLocation) {
    const maxAttempts = 30;
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const response = await fetch(operationLocation, {
          headers: {
            'Ocp-Apim-Subscription-Key': API_CONFIG.AZURE_DOCUMENT_INTELLIGENCE.KEY,
          },
        });

        if (!response.ok) {
          throw new Error(`Polling failed with status ${response.status}`);
        }

        const result = await response.json();

        if (result.status === 'succeeded') {
          return result;
        }

        if (result.status === 'failed') {
          throw new Error(result.error?.message || 'Azure processing failed');
        }

        await delay(1000);
      } catch (error) {
        console.error(`Azure polling attempt ${attempt + 1} failed:`, error);
        if (attempt === maxAttempts - 1) {
          throw error;
        }
        await delay(1000);
      }
    }

    throw new Error('Azure processing timed out');
  }

  formatAzureResult(azureResult) {
    const analyzeResult = azureResult?.analyzeResult || azureResult;
    if (!analyzeResult) {
      throw new Error('Invalid Azure response payload');
    }

    const extractedText = analyzeResult.content || '';
    const tables = analyzeResult.tables || [];
    const keyValuePairs = analyzeResult.keyValuePairs || [];

    return {
      success: true,
      extractedText,
      tables,
      keyValuePairs,
      raw: azureResult,
    };
  }
}

export const medicalAPI = new MedicalAPI();
export default medicalAPI;
