// API Configuration for the embedded chatbot
export const API_CONFIG = {
  BASE_URL: 'https://medical-assistant9-jmud.vercel.app/api',
  ENDPOINTS: {
    CHAT: '/chat',
    ANALYZE: '/analyze',
    IMAGE_ANALYZE: '/image-analyze',
    PARSE_PDF: '/parse-pdf',
    VOICE_QUERY: '/voice-query',
  },
  PDF_TO_IMAGES_API: 'https://pdf-process-natgwb1cv-zakwan05s-projects.vercel.app',
  PDF_TO_IMAGES_ENDPOINT: '/convert-pdf-to-images',
  AZURE_DOCUMENT_INTELLIGENCE: {
    ENDPOINT: 'https://docaii.cognitiveservices.azure.com/',
    KEY: process.env.EXPO_PUBLIC_AZURE_DOC_INTEL_KEY ?? '', // from .env (not in git),
    REGION: 'eastus',
  },
  TIMEOUT: 30000,
  MAX_FILE_SIZE: 10 * 1024 * 1024,
  SUPPORTED_FILE_TYPES: {
    IMAGES: ['image/jpeg', 'image/jpg', 'image/png', 'image/gif'],
    DOCUMENTS: [
      'application/pdf',
      'text/plain',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    AUDIO: ['audio/m4a', 'audio/mp3', 'audio/wav', 'audio/webm'],
  },
};

export const getApiUrl = (endpoint) => `${API_CONFIG.BASE_URL}${endpoint}`;

export const getPdfToImagesUrl = () =>
  `${API_CONFIG.PDF_TO_IMAGES_API}${API_CONFIG.PDF_TO_IMAGES_ENDPOINT}`;

export const getAzureDocumentIntelligenceUrl = () =>
  `${API_CONFIG.AZURE_DOCUMENT_INTELLIGENCE.ENDPOINT}documentintelligence/documentModels/prebuilt-layout:analyze?api-version=2024-11-30`;

export const getAzureHealthUrl = () => `${API_CONFIG.AZURE_DOCUMENT_INTELLIGENCE.ENDPOINT}`;

export const isFileTypeSupported = (mimeType) => {
  const allTypes = [
    ...API_CONFIG.SUPPORTED_FILE_TYPES.IMAGES,
    ...API_CONFIG.SUPPORTED_FILE_TYPES.DOCUMENTS,
    ...API_CONFIG.SUPPORTED_FILE_TYPES.AUDIO,
  ];
  return allTypes.includes(mimeType);
};

export const getFileCategory = (mimeType) => {
  if (API_CONFIG.SUPPORTED_FILE_TYPES.IMAGES.includes(mimeType)) return 'image';
  if (API_CONFIG.SUPPORTED_FILE_TYPES.DOCUMENTS.includes(mimeType)) return 'document';
  if (API_CONFIG.SUPPORTED_FILE_TYPES.AUDIO.includes(mimeType)) return 'audio';
  return 'other';
};

