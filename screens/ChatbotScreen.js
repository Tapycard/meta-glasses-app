import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
  Image,
  Alert,
  Dimensions,
  I18nManager,
  Keyboard,
  Modal,
  Animated,
  KeyboardAvoidingView,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { SharedHeader } from '../components/SharedHeader';
import { GlobalColors } from '../styles/global';
import { getMedicalDiagnosis, getMedicalDiagnosisStream, analyzeMedicalImage, analyzeMedicalImageStream } from '../utils/client-azure';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import Markdown from 'react-native-markdown-display';
import medicalAPI from '../services/MedicalAPI';
import { Audio } from 'expo-av';
import * as Speech from 'expo-speech';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import SmallVitalsModal from '../components/SmallVitalsModal';
import DetailedVitalsModal from '../components/DetailedVitalsModal';
import { getMedicalDataByCategory } from '../services/api';
import Storage from '../utils/storage';
import { Linking } from 'react-native';

// Try to import WebView, fallback if not available
let WebView = null;
try {
  WebView = require('react-native-webview').WebView;
} catch (e) {
  console.log('WebView not available, using fallback');
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const STRINGS = {
  en: {
    screenTitle: 'AI Wellness Assistant',
    greeting: 'Hello! I\'m your wellness assistant. How can I help you today?',
    placeholder: 'Type your message...',
    thinking: 'Thinking...',
    error: 'Sorry, I encountered an error. Please try again.',
    imagePermissionTitle: 'Permission required',
    imagePermissionMessage: 'Media library permission is required',
    imageError: 'Failed to pick image',
    documentButton: 'PDF',
    documentError: 'Please select a PDF document.',
    documentPickError: 'Failed to pick document',
    documentPreviewLabel: 'Attached PDF:',
    defaultPdfQuestion: 'Please summarize this document in simple language.',
    languageLabel: 'Response Language',
    english: 'English',
    arabic: 'Arabic',
    pdfProcessing: (name) => (name ? `Analyzing PDF "${name}"...` : 'Analyzing PDF...'),
    pdfAnalysisTitle: (name) => `PDF Analysis — ${name}`,
    pdfFollowUpTitle: (name) => `Follow-up answer based on ${name}`,
    pdfFollowUpIntro: 'Here is what I found based on the uploaded document:',
    pdfNoContent: 'I could not find readable content inside the PDF. Please verify the document.',
    pdfTooLarge: 'This document is too large. Maximum allowed size is 10MB.',
    pdfProcessingFailed: 'Sorry, I could not process the PDF. Please try again.',
    imageAnalysisFallback: 'Describe this image',
    audioPermissionTitle: 'Microphone access required',
    audioPermissionMessage: 'Please allow microphone access to record voice messages.',
    voiceRecording: 'Recording... tap again to stop.',
    voiceProcessing: 'Processing voice message...',
    voiceNoSpeech: 'No speech detected.',
    voicePlaying: 'Playing AI response... (Tap to stop)',
    voiceSpeechError: 'Failed to convert text to speech.',
    moodAnalysis: 'Looking at your mood based on activity data...',
    medicalPrediction: 'Preparing your wellness outlook...',
    noMedicalData: 'No activity data available for the selected date range.',
    viewPdf: 'View PDF',
    closePdf: 'Close PDF',
    serverError: 'Server error occurred. Please try again later or contact support.',
    deviceNotConnected: 'No device connected. Please connect a device first.',
    dataFetchError: 'Failed to fetch activity data. Please check your connection and try again.',
    authError: 'Authentication failed. Please log in again.',
    unauthorizedError: 'Session expired. Please log in again to continue.',
  },
  ar: {
    screenTitle: 'مساعد العافية الذكي',
    greeting: 'مرحباً! أنا مساعد العافية الخاص بك. كيف يمكنني مساعدتك اليوم؟',
    placeholder: 'اكتب رسالتك هنا...',
    thinking: 'جاري التفكير...',
    error: 'عذراً، حدث خطأ. حاول مرة أخرى.',
    imagePermissionTitle: 'يتطلب إذن',
    imagePermissionMessage: 'يلزم إذن الوصول إلى مكتبة الوسائط',
    imageError: 'فشل اختيار الصورة',
    documentButton: 'PDF',
    documentError: 'يرجى اختيار ملف PDF.',
    documentPickError: 'فشل اختيار الملف',
    documentPreviewLabel: 'ملف PDF المرفق:',
    defaultPdfQuestion: 'يرجى تلخيص هذا المستند بلغة بسيطة.',
    languageLabel: 'لغة الرد',
    english: 'الإنجليزية',
    arabic: 'العربية',
    pdfProcessing: (name) => (name ? `جاري تحليل ملف PDF "${name}"...` : 'جاري تحليل ملف PDF...'),
    pdfAnalysisTitle: (name) => `تحليل ملف PDF — ${name}`,
    pdfFollowUpTitle: (name) => `إجابة متابعة بناءً على ${name}`,
    pdfFollowUpIntro: 'إليك ما وجدته بناءً على المستند المرفوع:',
    pdfNoContent: 'تعذر العثور على محتوى قابل للقراءة داخل ملف PDF. يرجى التحقق من المستند.',
    pdfTooLarge: 'هذا المستند كبير جداً. الحد الأقصى المسموح به هو 10 ميجابايت.',
    pdfProcessingFailed: 'عذراً، لم أستطع معالجة ملف PDF. يرجى المحاولة مرة أخرى.',
    imageAnalysisFallback: 'صف هذه الصورة',
    audioPermissionTitle: 'يلزم الوصول إلى الميكروفون',
    audioPermissionMessage: 'يرجى السماح بالوصول إلى الميكروفون لتسجيل الرسائل الصوتية.',
    voiceRecording: 'جارٍ التسجيل... اضغط مرة أخرى للإيقاف.',
    voiceProcessing: 'جارٍ معالجة الرسالة الصوتية...',
    voiceNoSpeech: 'لم يتم اكتشاف كلام.',
    voicePlaying: 'جاري تشغيل رد الذكاء الاصطناعي... (انقر للإيقاف)',
    voiceSpeechError: 'فشل تحويل النص إلى كلام.',
    moodAnalysis: 'جاري قراءة حالتك المزاجية بناءً على بيانات النشاط...',
    medicalPrediction: 'جاري إعداد نظرة عامة على العافية...',
    noMedicalData: 'لا توجد بيانات نشاط متاحة للفترة الزمنية المحددة.',
    viewPdf: 'عرض ملف PDF',
    closePdf: 'إغلاق ملف PDF',
    serverError: 'حدث خطأ في الخادم. يرجى المحاولة مرة أخرى لاحقاً أو الاتصال بالدعم.',
    deviceNotConnected: 'لا يوجد جهاز متصل. يرجى الاتصال بجهاز أولاً.',
    dataFetchError: 'فشل جلب بيانات النشاط. يرجى التحقق من الاتصال والمحاولة مرة أخرى.',
    authError: 'فشل المصادقة. يرجى تسجيل الدخول مرة أخرى.',
    unauthorizedError: 'انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى للمتابعة.',
  },
};

// Remove placeholder-only bullet lines and numbered placeholders from AI replies
// Pre-process markdown to fix formatting issues
const preprocessMarkdown = (text) => {
  if (!text) return text;

  let processed = text;

  // Step 1: Add line breaks before bold text that appears after sentence endings
  // Pattern: sentence ending followed by bold text -> add double line break
  processed = processed.replace(/([.!?])\s*\*\*([^*]+?)\*\*:?\s*\n/g, '$1\n\n**$2:**\n\n');
  
  // Step 2: Ensure bold text at start of line has proper spacing before it
  // Pattern: text followed by newline and bold -> add extra newline
  processed = processed.replace(/([^\n])\n(\s*\*\*[^*]+?\*\*:?\s*)/g, '$1\n\n$2');

  // Step 3: Ensure bold headings have spacing after them
  processed = processed.replace(/(\*\*[^*]+?\*\*:?)\s*\n([^\n\*])/g, '$1\n\n$2');

  // Step 4: Convert standalone bold lines (that look like headings) to proper markdown headings
  // Only if they're on their own line and end with colon or are short
  processed = processed.replace(/^(\s*)\*\*([^*]{2,50}?)\*\*:?\s*$/gm, (match, indent, boldText) => {
    const trimmed = boldText.trim();
    // Only convert if it looks like a heading (short, ends with colon, or is a common heading pattern)
    if (trimmed.length < 50 && (trimmed.endsWith(':') || /^(Observations|Recommendations|Treatment|Diagnosis|Symptoms|Tests?|Results?)/i.test(trimmed))) {
      return `${indent}### ${trimmed}`;
    }
    return match; // Keep original if it doesn't look like a heading
  });

  // Step 5: Normalize excessive line breaks
  processed = processed.replace(/\n{4,}/g, '\n\n\n');
  processed = processed.replace(/\n{3,}/g, '\n\n');

  return processed.trim();
};

const sanitizeAssistantReply = (text, fallback = '') => {
  if (!text) return fallback;

  // Removed console.log for performance

  const cleaned = text
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return false;
      
      // Drop lines that are only bullets/dots/dashes (e.g., "- ..." or "....")
      if (/^[-*•]?\s*(\.{2,}|[-–—]{2,}|•{2,})\s*$/.test(trimmed)) {
        return false;
      }
      
      // ONLY drop lines that contain ONLY numbers with periods and spaces, nothing else
      // This matches "1. 2. 3." but NOT "1. Symptom name - description"
      // Check if line has ONLY numbers, periods, and spaces (no letters or other content)
      if (/^(\d+\.\s*)+$/.test(trimmed) && !/[a-zA-Z\u0600-\u06FF]/.test(trimmed)) {
        return false;
      }
      
      return true;
    })
    .join('\n')
    .trim();

  // Only remove standalone placeholder lines that are ONLY numbers
  // Don't touch lines that have content after numbers
  let withoutNumberedPlaceholders = cleaned.split('\n')
    .filter(line => {
      const trimmed = line.trim();
      // Only remove if line is ONLY numbers with periods/spaces and has no letters
      if (/^(\d+\.\s*){2,}$/.test(trimmed) && !/[a-zA-Z\u0600-\u06FF]/.test(trimmed)) {
        return false;
      }
      return true;
    })
    .join('\n');
  
  // Clean up multiple consecutive newlines
  withoutNumberedPlaceholders = withoutNumberedPlaceholders.replace(/\n{3,}/g, '\n\n').trim();

  // Pre-process markdown for better formatting
  const preprocessed = preprocessMarkdown(withoutNumberedPlaceholders);

  // Removed console.log for performance
  return preprocessed || fallback || text;
};

// From .env (not in git).
const OPENAI_API_KEY = process.env.EXPO_PUBLIC_OPENAI_API_KEY ?? '';

// Custom text renderer that properly handles formatting and spacing
const renderFormattedText = (content, textColor, headingColor, isRTL) => {
  if (!content) return null;

  const lines = content.split('\n');
  const elements = [];

  for (let i = 0; i < lines.length; i++) {
    // Don't trim - preserve original text, especially for Arabic
    const line = lines[i];
    const trimmedLine = line.trim();
    
    // Skip empty lines but add spacing
    if (!trimmedLine) {
      if (i < lines.length - 1 && lines[i + 1]?.trim()) {
        elements.push(<View key={`spacer-${i}`} style={{ height: 8 }} />);
      }
      continue;
    }

    // Check if line is a bold heading (starts and ends with **)
    const boldMatch = trimmedLine.match(/^\*\*(.+?)\*\*:?\s*$/);
    if (boldMatch) {
      // This is a heading - render with proper spacing
      elements.push(
        <View key={`heading-${i}`} style={{ 
          marginBottom: 10, 
          marginTop: i > 0 ? 8 : 0, 
          flexDirection: isRTL ? 'row-reverse' : 'row',
          alignSelf: isRTL ? 'flex-end' : 'flex-start', // CRITICAL: Right align for Arabic
          width: '100%', // Take full width for proper alignment
        }}>
          <Text style={{
            fontWeight: '700',
            color: headingColor,
            fontSize: 16,
            lineHeight: 24,
            textAlign: isRTL ? 'right' : 'left',
            flexShrink: 1,
            flexWrap: 'wrap',
            writingDirection: isRTL ? 'rtl' : 'ltr',
            alignSelf: isRTL ? 'flex-end' : 'flex-start', // CRITICAL: Right align for Arabic
          }}>
            {boldMatch[1]}
          </Text>
        </View>
      );
      continue;
    }

    // Check for markdown headings
    const h1Match = line.match(/^#\s+(.+)$/);
    const h2Match = line.match(/^##\s+(.+)$/);
    const h3Match = line.match(/^###\s+(.+)$/);
    
    if (h1Match) {
      elements.push(
        <View key={`h1-${i}`} style={{ 
          marginBottom: 12, 
          marginTop: i > 0 ? 8 : 0, 
          flexDirection: isRTL ? 'row-reverse' : 'row',
          alignSelf: isRTL ? 'flex-end' : 'flex-start', // CRITICAL: Right align for Arabic
          width: '100%', // Take full width for proper alignment
        }}>
          <Text style={{
            fontWeight: '700',
            color: headingColor,
            fontSize: 20,
            lineHeight: 28,
            textAlign: isRTL ? 'right' : 'left',
            flexShrink: 1,
            flexWrap: 'wrap',
            writingDirection: isRTL ? 'rtl' : 'ltr',
            alignSelf: isRTL ? 'flex-end' : 'flex-start', // CRITICAL: Right align for Arabic
          }}>
            {h1Match[1]}
          </Text>
        </View>
      );
      continue;
    }
    
    if (h2Match) {
      elements.push(
        <View key={`h2-${i}`} style={{ 
          marginBottom: 10, 
          marginTop: i > 0 ? 8 : 0, 
          flexDirection: isRTL ? 'row-reverse' : 'row',
          alignSelf: isRTL ? 'flex-end' : 'flex-start', // CRITICAL: Right align for Arabic
          width: '100%', // Take full width for proper alignment
        }}>
          <Text style={{
            fontWeight: '600',
            color: headingColor,
            fontSize: 18,
            lineHeight: 26,
            textAlign: isRTL ? 'right' : 'left',
            flexShrink: 1,
            flexWrap: 'wrap',
            writingDirection: isRTL ? 'rtl' : 'ltr',
            alignSelf: isRTL ? 'flex-end' : 'flex-start', // CRITICAL: Right align for Arabic
          }}>
            {h2Match[1]}
          </Text>
        </View>
      );
      continue;
    }
    
    if (h3Match) {
      elements.push(
        <View key={`h3-${i}`} style={{ 
          marginBottom: 8, 
          marginTop: i > 0 ? 6 : 0, 
          flexDirection: isRTL ? 'row-reverse' : 'row',
          alignSelf: isRTL ? 'flex-end' : 'flex-start', // CRITICAL: Right align for Arabic
          width: '100%', // Take full width for proper alignment
        }}>
          <Text style={{
            fontWeight: '600',
            color: headingColor,
            fontSize: 16,
            lineHeight: 24,
            textAlign: isRTL ? 'right' : 'left',
            flexShrink: 1,
            flexWrap: 'wrap',
            writingDirection: isRTL ? 'rtl' : 'ltr',
            alignSelf: isRTL ? 'flex-end' : 'flex-start', // CRITICAL: Right align for Arabic
          }}>
            {h3Match[1]}
          </Text>
        </View>
      );
      continue;
    }

    // Regular paragraph - parse inline bold (use original line, not trimmed)
    const parts = [];
    const boldRegex = /\*\*([^*]+?)\*\*/g;
    let match;
    let lastIndex = 0;
    const lineToProcess = line; // Use original line to preserve spacing

    while ((match = boldRegex.exec(lineToProcess)) !== null) {
      // Add text before bold
      if (match.index > lastIndex) {
        const beforeText = lineToProcess.substring(lastIndex, match.index);
        if (beforeText) {
          parts.push(
            <Text key={`text-${i}-${lastIndex}`} style={{ 
              color: textColor, 
              fontSize: 16, 
              lineHeight: 24,
              writingDirection: isRTL ? 'rtl' : 'ltr',
            }}>
              {beforeText}
            </Text>
          );
        }
      }
      
      // Add bold text
      parts.push(
        <Text key={`bold-${i}-${match.index}`} style={{ 
          fontWeight: '700', 
          color: headingColor, 
          fontSize: 16, 
          lineHeight: 24,
          writingDirection: isRTL ? 'rtl' : 'ltr',
        }}>
          {match[1]}
        </Text>
      );
      
      lastIndex = match.index + match[0].length;
    }

    // Add remaining text
    if (lastIndex < lineToProcess.length) {
      const remainingText = lineToProcess.substring(lastIndex);
      if (remainingText.trim()) { // Only add if there's actual content
        parts.push(
          <Text key={`text-${i}-${lastIndex}`} style={{ 
            color: textColor, 
            fontSize: 16, 
            lineHeight: 24,
            writingDirection: isRTL ? 'rtl' : 'ltr',
          }}>
            {remainingText}
          </Text>
        );
      }
    }

    // If no bold found, render as plain text (use trimmed for display but preserve structure)
    if (parts.length === 0) {
      parts.push(
        <Text key={`plain-${i}`} style={{ 
          color: textColor, 
          fontSize: 16, 
          lineHeight: 24,
          writingDirection: isRTL ? 'rtl' : 'ltr',
        }}>
          {trimmedLine || line} {/* Use trimmed if available, otherwise original */}
        </Text>
      );
    }

    elements.push(
      <View key={`para-${i}`} style={{ 
        marginBottom: 12, 
        marginTop: 0, 
        flexDirection: isRTL ? 'row-reverse' : 'row',
        alignSelf: isRTL ? 'flex-end' : 'flex-start', // CRITICAL: Right align for Arabic
        flexShrink: 1,
        flexGrow: 0, // Prevent View from expanding
        width: 'auto', // Use auto width to allow shrinking to content
        minWidth: 0, // Allow shrinking below content size
      }}>
        <Text style={{ 
          textAlign: isRTL ? 'right' : 'left', 
          flexShrink: 1,
          flexWrap: 'wrap',
          writingDirection: isRTL ? 'rtl' : 'ltr',
          flexGrow: 0, // Prevent Text from expanding
          alignSelf: isRTL ? 'flex-end' : 'flex-start', // CRITICAL: Right align for Arabic
        }}>
          {parts}
        </Text>
      </View>
    );
  }

  return <View style={{ 
    alignSelf: isRTL ? 'flex-end' : 'flex-start', // CRITICAL: Right align for Arabic
    flexShrink: 1,
    flexGrow: 0, // Prevent from growing
    width: 'auto', // Use auto width to allow shrinking to content
    minWidth: 0, // Allow shrinking below content size
  }}>{elements}</View>;
};

// Smooth animated typing cursor component
const TypingCursor = React.memo(({ color }) => {
  const opacity = useRef(new Animated.Value(1)).current;
  
  useEffect(() => {
    const animate = () => {
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.2,
          duration: 500,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
      ]).start(() => animate());
    };
    animate();
  }, [opacity]);
  
  return (
    <Animated.Text style={[styles.typingCursor, { color, opacity }]}>
      ▊
    </Animated.Text>
  );
});

// Message Component - MEMOIZED for performance
const ChatMessage = React.memo(({ message, language }) => {
  const isUser = message.role === 'user';
  // WhatsApp-style colors: white text on primary color for user, dark text on white for assistant
  const textColor = isUser ? '#FFFFFF' : '#111B21'; // White text for user (on primary color), dark for assistant
  const headingColor = isUser ? '#FFFFFF' : '#111B21';
  const blockBackground = isUser ? 'rgba(0,0,0,0.05)' : '#EBF8FF';
  const codeBlockBackground = isUser ? 'rgba(0,0,0,0.08)' : '#F7FAFC';
  
  // WhatsApp-style: User messages ALWAYS on right, Assistant ALWAYS on left
  // Text alignment within bubbles follows language (RTL for Arabic, LTR for English)
  const isRTL = language === 'ar'; // For text alignment only

  // User messages always right, Assistant messages always left (like WhatsApp)
  // Force LTR direction for container to prevent RTL from reversing layout
  const containerStyle = {
    flexDirection: 'row',
    justifyContent: isUser ? 'flex-end' : 'flex-start',
    alignSelf: isUser ? 'flex-end' : 'flex-start',
    direction: 'ltr', // Force LTR for positioning, ignore parent RTL
    width: '100%', // Take full width for proper alignment
  };

  return (
    <View
      key={`msg-${message.id}`}
      style={[
        styles.messageContainer,
        containerStyle,
      ]}
    >
      <View
        style={[
          styles.messageBubble,
          isUser 
            ? [styles.userMessageBubble, styles.userMessageBubbleDynamic]
            : [styles.assistantMessageBubble, isRTL && styles.assistantMessageBubbleRTL],
        ]}
      >
        {message.imageUrl && (
          <Image
            source={{ uri: message.imageUrl }}
            style={styles.messageImage}
            resizeMode="cover"
            cache="force-cache"
            loadingIndicatorSource={null}
          />
        )}
        {message.content && (
          <View style={[
            styles.markdownContainer, 
            isRTL && styles.markdownContainerRTL,
            // Remove fixed width to allow bubble to shrink to content
            { flexShrink: 1, flexGrow: 0 }
          ]}>
            {renderFormattedText(message.content, textColor, headingColor, isRTL)}
            {message.isStreaming && <TypingCursor color={textColor} />}
          </View>
        )}
      </View>
    </View>
  );
}, (prevProps, nextProps) => {
  // Custom comparison - re-render if message content, streaming status, or language changes
  return prevProps.message.id === nextProps.message.id &&
         prevProps.message.content === nextProps.message.content &&
         (prevProps.message.isStreaming === nextProps.message.isStreaming) &&
         prevProps.language === nextProps.language;
});

export default function ChatbotScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [language, setLanguage] = useState('en');
  const [messages, setMessages] = useState([
    { id: 'init', role: 'assistant', content: STRINGS.en.greeting },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null);
  const [attachedDocument, setAttachedDocument] = useState(null);
  const [voiceStatus, setVoiceStatus] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recording, setRecording] = useState(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [showVitalsModal, setShowVitalsModal] = useState(false);
  const [showDetailedModal, setShowDetailedModal] = useState(false);
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [pdfPreviewUri, setPdfPreviewUri] = useState(null);
  
  const scrollViewRef = useRef(null);
  const inputContainerRef = useRef(null);
  const strings = STRINGS[language];
  const speechRef = useRef({ isActive: false, timeoutId: null });
  
  // Cache for medical data - fetch once, reuse for filtering
  const medicalDataCache = useRef({ data: null, timestamp: null, cacheDuration: 5 * 60 * 1000 }); // 5 minutes cache
  
  // Request tracking to prevent response mixing
  const currentRequestIdRef = useRef(null);
  const requestCounterRef = useRef(0);

  // Update greeting message when language changes
  useEffect(() => {
    setMessages((prev) => {
      const newMessages = [...prev];
      const initMessage = newMessages.find(m => m.id === 'init');
      if (initMessage) {
        initMessage.content = STRINGS[language].greeting;
      }
      return newMessages;
    });
  }, [language]);

  // RTL Support
  useEffect(() => {
    if (language === 'ar') {
      I18nManager.forceRTL(true);
      I18nManager.allowRTL(true);
    } else {
      I18nManager.forceRTL(false);
      I18nManager.allowRTL(false);
    }
    // Force re-render after RTL change
    if (Platform.OS === 'android') {
      // On Android, we need to restart the app for RTL changes to take effect
      // But we can still update the UI direction
    }
  }, [language]);

  // Keyboard handling - Simplified for KeyboardAvoidingView
  useEffect(() => {
    const keyboardDidShowListener = Keyboard.addListener('keyboardDidShow', (event) => {
      setKeyboardVisible(true);
      setKeyboardHeight(event.endCoordinates.height);
      // Delay scroll to ensure keyboard is fully shown
      setTimeout(() => scrollToBottom(), 100);
    });
    
    const keyboardDidHideListener = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardVisible(false);
      setKeyboardHeight(0);
    });

    const keyboardWillShowListener = Keyboard.addListener('keyboardWillShow', () => {
      setTimeout(() => scrollToBottom(), 50);
    });

    return () => {
      keyboardDidShowListener?.remove();
      keyboardDidHideListener?.remove();
      keyboardWillShowListener?.remove();
    };
  }, [scrollToBottom]);

  // Scroll to bottom - OPTIMIZED: use requestAnimationFrame instead of setTimeout
  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Dismiss keyboard when attachments are added/removed - OPTIMIZED
  useEffect(() => {
    if (selectedImage || attachedDocument) {
      requestAnimationFrame(() => {
        Keyboard.dismiss();
      });
    }
  }, [selectedImage, attachedDocument]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recording) {
        recording.stopAndUnloadAsync().catch(() => null);
      }
      if (speechRef.current.timeoutId) {
        clearTimeout(speechRef.current.timeoutId);
      }
      Speech.stop();
    };
  }, [recording]);

  // Helper function to handle API errors - Enhanced with network handler
  const handleApiError = (error, defaultMessage) => {
    // Import network handler dynamically
    const { handleNetworkError } = require('../utils/networkHandler');
    
    // Use network handler for better error messages
    const networkError = handleNetworkError(error, defaultMessage);
    
    // Don't log 401 errors repeatedly - they're handled by interceptor
    const statusCode = error?.response?.status || error?.status || error?.statusCode;
    if (statusCode !== 401) {
      if (__DEV__) console.error('API Error:', error);
    }
    
    // Return user-friendly message from network handler
    if (networkError.message && networkError.message !== defaultMessage) {
      return networkError.message;
    }
    
    // Handle 401 Unauthorized - authentication failed
    if (statusCode === 401) {
      return strings.unauthorizedError || 'Authentication failed. Please log in again.';
    }
    
    // Handle 500 Server Error
    if (statusCode === 500) {
      return strings.serverError || 'Server error. Please try again later.';
    }
    
    // Handle 400 Bad Request
    if (statusCode === 400) {
      const errorData = error?.response?.data;
      if (errorData?.message) {
        const msg = String(errorData.message).toLowerCase();
        if (msg.includes('auth') || msg.includes('token') || msg.includes('login')) {
          return strings.authError || 'Authentication error. Please log in again.';
        }
      }
    }
    
    // Check if error message contains specific info
    if (error?.message) {
      const errorMsg = String(error.message).toLowerCase();
      if (errorMsg.includes('device') || errorMsg.includes('no device') || errorMsg.includes('device_id')) {
        return strings.deviceNotConnected || 'Device not connected. Please check your device connection.';
      }
      if (errorMsg.includes('auth') || errorMsg.includes('unauthorized') || errorMsg.includes('token')) {
        return strings.unauthorizedError || 'Authentication failed. Please log in again.';
      }
    }
    
    // Check error response data for more details
    if (error?.response?.data) {
      const errorData = error.response.data;
      if (typeof errorData === 'string') {
        const msg = errorData.toLowerCase();
        if (msg.includes('device')) {
          return strings.deviceNotConnected || 'Device not connected. Please check your device connection.';
        }
        if (msg.includes('auth') || msg.includes('unauthorized') || msg.includes('token')) {
          return strings.unauthorizedError || 'Authentication failed. Please log in again.';
        }
      }
      if (typeof errorData === 'object' && errorData.message) {
        const msg = String(errorData.message).toLowerCase();
        if (msg.includes('device')) {
          return strings.deviceNotConnected || 'Device not connected. Please check your device connection.';
        }
        if (msg.includes('auth') || msg.includes('unauthorized') || msg.includes('token')) {
          return strings.unauthorizedError || 'Authentication failed. Please log in again.';
        }
      }
    }
    
    // Return network handler message or default
    return networkError.message || defaultMessage || strings.error || 'An error occurred. Please try again.';
  };

  // Format date for API - matches HealthTab and DetailedVitalsModal format (NO SECONDS)
  const formatDateTimeForAPI = (date) => {
    if (!date) return '';
    const d = new Date(date);
    const pad = (n) => String(n).padStart(2, '0');
    // Format: YYYY-MM-DD HH:mm (NO seconds - this is what the API expects)
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  // Fetch all medical data once (no date filtering) - with caching
  const fetchAllMedicalData = async (forceRefresh = false) => {
    try {
      // Check cache first
      const now = Date.now();
      if (!forceRefresh && medicalDataCache.current.data && medicalDataCache.current.timestamp) {
        const cacheAge = now - medicalDataCache.current.timestamp;
        if (cacheAge < medicalDataCache.current.cacheDuration) {
          if (__DEV__) console.log('Using cached medical data');
          return medicalDataCache.current.data;
        }
      }

      const deviceId = await Storage.getDeviceId();
      if (!deviceId) {
        return null;
      }

      if (__DEV__) console.log('Fetching all medical data (90 days range)...');

      // Get a wide date range to fetch all available data (last 90 days)
      const end = new Date();
      const start = new Date();
      start.setDate(end.getDate() - 90); // Last 90 days to get all data
      start.setHours(0, 0, 0, 0); // Start of day
      end.setHours(23, 59, 59, 999); // End of day

      const formatDate = (d) => {
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      };

      const formattedDateFrom = formatDate(start);
      const formattedDateTo = formatDate(end);

      // Fetch all data once - SINGLE API CALL with wide range
      const [heartData, bloodData, tempData, oxygenData] = await Promise.all([
        getMedicalDataByCategory(deviceId, 'heart', formattedDateFrom, formattedDateTo).catch((err) => {
          return { data: [] };
        }),
        getMedicalDataByCategory(deviceId, 'blood', formattedDateFrom, formattedDateTo).catch((err) => {
          return { data: [] };
        }),
        getMedicalDataByCategory(deviceId, 'temperature', formattedDateFrom, formattedDateTo).catch((err) => {
          return { data: [] };
        }),
        getMedicalDataByCategory(deviceId, 'oxygen', formattedDateFrom, formattedDateTo).catch((err) => {
          return { data: [] };
        }),
      ]);

      // Extract data - handle multiple response structures
      const extractData = (response, category) => {
        if (!response) {
          if (__DEV__) console.log(`${category}: No response`);
          return [];
        }
        
        // Log response structure for debugging
        if (__DEV__) console.log(`${category} response structure:`, {
          hasStatusCode: !!response.status_code,
          statusCode: response.status_code,
          hasData: !!response.data,
          dataIsArray: Array.isArray(response.data),
          dataType: typeof response.data,
          dataLength: Array.isArray(response.data) ? response.data.length : 'N/A',
        });
        
        // Check if response has status_code 200 and data
        if (response.status_code === 200 && response.data) {
          const data = Array.isArray(response.data) ? response.data : [];
          if (__DEV__) console.log(`${category}: Extracted ${data.length} items from status_code 200`);
          return data;
        }
        // Check if response has data property
        if (response.data) {
          const data = Array.isArray(response.data) ? response.data : (response.data?.data || []);
          if (__DEV__) console.log(`${category}: Extracted ${data.length} items from data property`);
          return data;
        }
        // Check if response is directly an array
        if (Array.isArray(response)) {
          if (__DEV__) console.log(`${category}: Response is array, ${response.length} items`);
          return response;
        }
        
        if (__DEV__) console.log(`${category}: No data found in response`);
        return [];
      };

      const allData = {
        heart: extractData(heartData, 'heart'),
        blood: extractData(bloodData, 'blood'),
        temperature: extractData(tempData, 'temperature'),
        oxygen: extractData(oxygenData, 'oxygen'),
      };

      // Cache the data
      medicalDataCache.current = {
        data: allData,
        timestamp: now,
        cacheDuration: medicalDataCache.current.cacheDuration,
      };

      if (__DEV__) console.log('Medical data fetched and cached:', {
        heart: allData.heart.length,
        blood: allData.blood.length,
        temperature: allData.temperature.length,
        oxygen: allData.oxygen.length,
        dateRange: `${formattedDateFrom} to ${formattedDateTo}`,
      });

      return allData;
    } catch (error) {
      if (__DEV__) console.error('Error fetching all medical data:', error);
      return null;
    }
  };

  // Filter data by date range - CLIENT SIDE FILTERING
  const filterDataByDateRange = (allData, dateRange) => {
    if (!allData) return { heart: [], blood: [], temperature: [], oxygen: [] };

    const now = new Date();
    let cutoffDate = new Date();

    // Calculate cutoff date based on range
    if (dateRange === 'daily') {
      cutoffDate = new Date(now);
      cutoffDate.setHours(0, 0, 0, 0); // Start of today
    } else if (dateRange === 'weekly') {
      cutoffDate = new Date(now);
      cutoffDate.setDate(now.getDate() - 6); // 7 days ago (includes today = 7 days total)
      cutoffDate.setHours(0, 0, 0, 0);
    } else if (dateRange === 'monthly') {
      cutoffDate = new Date(now);
      cutoffDate.setDate(now.getDate() - 29); // 30 days ago (includes today = 30 days total)
      cutoffDate.setHours(0, 0, 0, 0);
    } else {
      cutoffDate = new Date(now);
      cutoffDate.setDate(now.getDate() - 6); // Default to weekly
      cutoffDate.setHours(0, 0, 0, 0);
    }

    // Filter function - handles different date field names and formats
    const filterByDate = (items) => {
      if (!Array.isArray(items)) return [];
      return items.filter(item => {
        // Try different date field names
        const dateStr = item.created_at || item.time || item.timestamp || item.date || item.Date || item.Time || item.createdAt;
        if (!dateStr) return false;
        
        let itemDate;
        try {
          itemDate = new Date(dateStr);
          // Check if date is valid
          if (isNaN(itemDate.getTime())) return false;
        } catch (e) {
          return false;
        }
        
        // Compare dates (ignore time for date-only comparisons)
        const itemDateOnly = new Date(itemDate.getFullYear(), itemDate.getMonth(), itemDate.getDate());
        const cutoffDateOnly = new Date(cutoffDate.getFullYear(), cutoffDate.getMonth(), cutoffDate.getDate());
        const nowDateOnly = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        
        return itemDateOnly >= cutoffDateOnly && itemDateOnly <= nowDateOnly;
      });
    };

    const filtered = {
      heart: filterByDate(allData.heart),
      blood: filterByDate(allData.blood),
      temperature: filterByDate(allData.temperature),
      oxygen: filterByDate(allData.oxygen),
    };

    if (__DEV__) console.log(`Filtered data for ${dateRange}:`, {
      heart: `${filtered.heart.length}/${allData.heart.length}`,
      blood: `${filtered.blood.length}/${allData.blood.length}`,
      temperature: `${filtered.temperature.length}/${allData.temperature.length}`,
      oxygen: `${filtered.oxygen.length}/${allData.oxygen.length}`,
      cutoffDate: cutoffDate.toISOString().split('T')[0],
      now: now.toISOString().split('T')[0],
    });

    return filtered;
  };

  // Analyze mood based on medical data by date
  const analyzeMoodFromMedicalData = async (dateRange = 'weekly') => {
    try {
      const deviceId = await Storage.getDeviceId();
      if (!deviceId) {
        return strings.deviceNotConnected;
      }

      // Fetch all data once
      const allData = await fetchAllMedicalData();
      if (!allData) {
        return strings.deviceNotConnected;
      }

      // Filter by date range
      const filteredData = filterDataByDateRange(allData, dateRange);

      const hasData = Object.values(filteredData).some(arr => Array.isArray(arr) && arr.length > 0);
      if (!hasData) {
        return strings.noMedicalData;
      }

      // Get period text for prompt
      const periodText = dateRange === 'daily' 
        ? (language === 'ar' ? 'اليوم' : 'today')
        : dateRange === 'weekly'
        ? (language === 'ar' ? 'آخر 7 أيام' : 'the last 7 days')
        : (language === 'ar' ? 'آخر 30 يوماً' : 'the last 30 days');

      const prompt = language === 'ar'
        ? `استناداً إلى بيانات النشاط التالية للفترة ${periodText}، قدّم لمحة عامة وودودة عن الحالة المزاجية للمستخدم (دون تشخيص) بناءً على:
        
        - معدل ضربات القلب: ${JSON.stringify(filteredData.heart.slice(-10))}
        - ضغط الدم: ${JSON.stringify(filteredData.blood.slice(-10))}
        - درجة الحرارة: ${JSON.stringify(filteredData.temperature.slice(-10))}
        - مستوى الأكسجين: ${JSON.stringify(filteredData.oxygen.slice(-10))}
        
        قدّم لمحة عامة عن الحالة المزاجية ونصائح بسيطة لنمط الحياة. لا تشخيص. أجب باللغة العربية فقط.`
        : `Using the following activity data for ${periodText}, give a friendly, general mood overview for the user (no diagnosis) based on:
        
        - Heart Rate: ${JSON.stringify(filteredData.heart.slice(-10))}
        - Blood Pressure: ${JSON.stringify(filteredData.blood.slice(-10))}
        - Temperature: ${JSON.stringify(filteredData.temperature.slice(-10))}
        - Oxygen Level: ${JSON.stringify(filteredData.oxygen.slice(-10))}
        
        Provide a general mood overview with simple lifestyle tips. No diagnosis.`;

      const response = await getMedicalDiagnosis(prompt, [], language);
      return response || strings.error;
    } catch (error) {
      if (__DEV__) console.error('Mood analysis error:', error);
      return handleApiError(error, strings.error);
    }
  };

  // Generate medical prediction based on medical data by date
  const generateMedicalPrediction = async (dateRange = 'weekly') => {
    try {
      const deviceId = await Storage.getDeviceId();
      if (!deviceId) {
        return strings.deviceNotConnected;
      }

      // Fetch all data once
      const allData = await fetchAllMedicalData();
      if (!allData) {
        return strings.deviceNotConnected;
      }

      // Filter by date range
      const filteredData = filterDataByDateRange(allData, dateRange);

      const hasData = Object.values(filteredData).some(arr => Array.isArray(arr) && arr.length > 0);
      if (!hasData) {
        return strings.noMedicalData;
      }

      // Get period text for prompt
      const periodText = dateRange === 'daily' 
        ? (language === 'ar' ? 'اليوم' : 'today')
        : dateRange === 'weekly'
        ? (language === 'ar' ? 'آخر 7 أيام' : 'the last 7 days')
        : (language === 'ar' ? 'آخر 30 يوماً' : 'the last 30 days');

      const prompt = language === 'ar'
        ? `بناءً على بيانات النشاط التالية للفترة ${periodText}، قدّم نظرة عامة على العافية:
        
        - معدل ضربات القلب: ${JSON.stringify(filteredData.heart)}
        - ضغط الدم: ${JSON.stringify(filteredData.blood)}
        - درجة الحرارة: ${JSON.stringify(filteredData.temperature)}
        - مستوى الأكسجين: ${JSON.stringify(filteredData.oxygen)}
        
        صف الاتجاهات العامة في القراءات وقدّم نصائح عامة لنمط الحياة. لا تشخّص ولا تذكر أمراضاً، واقترح مختصاً مؤهلاً لأي استفسار. أجب باللغة العربية فقط.`
        : `Based on the following activity data for ${periodText}, give a general wellness outlook:
        
        - Heart Rate: ${JSON.stringify(filteredData.heart)}
        - Blood Pressure: ${JSON.stringify(filteredData.blood)}
        - Temperature: ${JSON.stringify(filteredData.temperature)}
        - Oxygen Level: ${JSON.stringify(filteredData.oxygen)}
        
        Describe general trends in the readings and give general lifestyle tips. Do not diagnose or name conditions; suggest a qualified professional for any concern.`;

      const response = await getMedicalDiagnosis(prompt, [], language);
      return response || strings.error;
    } catch (error) {
      if (__DEV__) console.error('Medical prediction error:', error);
      return handleApiError(error, strings.error);
    }
  };

  // Check if message contains mood or prediction request and detect date range
  const checkForMoodOrPredictionRequest = (text) => {
    const lowerText = text.toLowerCase();
    const isArabic = /[\u0600-\u06FF]/.test(text);
    
    // Detect date range from text
    let dateRange = 'weekly'; // default to weekly (last 7 days)
    
    if (isArabic) {
      // Arabic date range detection
      if (/يوم|اليوم|يومي|اليوم/i.test(text)) {
        dateRange = 'daily';
      } else if (/أسبوع|أسبوعي|أسبوعين|أسبوع/i.test(text)) {
        dateRange = 'weekly';
      } else if (/شهر|شهري|شهرين|شهر/i.test(text)) {
        dateRange = 'monthly';
      }
      
      return {
        isMoodRequest: /حالة.*مزاج|مزاج|مشاعر|عاطف/i.test(text) || /تحليل.*مزاج/i.test(text),
        isPredictionRequest: /تنبؤ|توقع|مستقبل.*صحة|توقعات/i.test(text),
        dateRange,
      };
    } else {
      // English date range detection
      if (/today|daily|day|this day/i.test(lowerText)) {
        dateRange = 'daily';
      } else if (/week|weekly|7 days|seven days/i.test(lowerText)) {
        dateRange = 'weekly';
      } else if (/month|monthly|30 days|thirty days/i.test(lowerText)) {
        dateRange = 'monthly';
      }
      
      return {
        isMoodRequest: /mood|emotion|feeling|emotional.*state/i.test(lowerText),
        isPredictionRequest: /prediction|predict|forecast|future.*health/i.test(lowerText),
        dateRange,
      };
    }
  };

  // Send message handler
  const handleSendMessage = async (overrideText = null, isVoiceMessage = false) => {
    const text = overrideText !== null ? overrideText : input;
    const trimmedText = text.trim();
    const hasText = trimmedText.length > 0;
    const hasImage = !!selectedImage;
    const hasDocument = !!attachedDocument;

    if ((!hasText && !hasImage && !hasDocument) || isLoading) return;
    
    // Generate unique request ID for this message
    requestCounterRef.current += 1;
    const requestId = `req-${Date.now()}-${requestCounterRef.current}-${Math.random().toString(36).substr(2, 9)}`;
    currentRequestIdRef.current = requestId;

    // Only use PDF context if user explicitly asks about it
    // Check if user's message explicitly references the PDF or asks a follow-up question
    const pdfFollowUpKeywords = language === 'ar' 
      ? ['pdf', 'ملف pdf', 'الملف', 'المستند', 'التحليل', 'عن الملف', 'بخصوص الملف', 'حول الملف', 'سؤال عن', 'متابعة', 'بناءً على الملف', 'في الملف', 'من الملف', 'النتائج', 'التحاليل']
      : ['pdf', 'document', 'about the pdf', 'about the document', 'regarding the pdf', 'based on the pdf', 'from the pdf', 'in the pdf', 'follow up', 'follow-up', 'question about', 'ask about', 'the results', 'the analysis'];
    
    // Check if message explicitly references PDF (must contain PDF-related keywords)
    const hasPdfFollowUpIntent = hasText && pdfFollowUpKeywords.some(keyword => {
      const lowerText = trimmedText.toLowerCase();
      const lowerKeyword = keyword.toLowerCase();
      return lowerText.includes(lowerKeyword);
    });
    
    // Only find PDF follow-up target if user explicitly asks about it
    // If no explicit PDF reference, treat as new topic (followUpTarget = null)
    const followUpTarget = !hasImage && !hasDocument && hasText && hasPdfFollowUpIntent
      ? [...messages].reverse().find((m) => m.azureData && m.pdfName)
      : null;

    const currentImage = selectedImage;
    const currentDocument = attachedDocument;

    const userMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: hasText
        ? trimmedText
        : hasDocument
        ? `${strings.documentPreviewLabel} ${currentDocument.name}`
        : strings.imageAnalysisFallback,
      imageUrl: hasImage ? currentImage : null,
    };

    setMessages((prev) => [...prev, userMessage]);
    if (overrideText === null) setInput('');
    if (hasImage) setSelectedImage(null);

    setIsLoading(true);

    try {
      let assistantReply = '';

      if (hasImage && currentImage) {
        // STREAMING: Use streaming for image analysis
        const imagePrompt = trimmedText || (language === 'ar' ? 'صف هذه الصورة' : strings.imageAnalysisFallback);
        
        // Create streaming message immediately
        const streamingMessageId = `ai-streaming-${requestId}`;
        setMessages((prev) => {
          if (currentRequestIdRef.current !== requestId) {
            return prev;
          }
          return [
            ...prev,
            { id: streamingMessageId, role: 'assistant', content: '', isStreaming: true },
          ];
        });
        
        setIsLoading(false);
        
        let streamedContent = '';
        let voiceTextAccumulator = '';
        
        try {
          // Start voice playback early for voice messages
          if (isVoiceMessage) {
            // Start playing as soon as we have some text
            let voiceStarted = false;
            
            for await (const chunk of analyzeMedicalImageStream(currentImage, imagePrompt, language)) {
              if (currentRequestIdRef.current !== requestId) {
                return;
              }
              
              streamedContent += chunk;
              voiceTextAccumulator += chunk;
              
              // Start voice after accumulating some text (50 chars)
              if (isVoiceMessage && !voiceStarted && voiceTextAccumulator.length > 50) {
                voiceStarted = true;
                // Start playing voice in background
                playAudioResponse(voiceTextAccumulator).catch(() => {
                  setIsPlayingAudio(false);
                  setVoiceStatus('');
                });
              }
              
              setMessages((prev) => {
                if (currentRequestIdRef.current !== requestId) {
                  return prev;
                }
                return prev.map((msg) =>
                  msg.id === streamingMessageId
                    ? { ...msg, content: streamedContent, isStreaming: true }
                    : msg
                );
              });
              
              setTimeout(() => scrollToBottom(), 50);
            }
            
            assistantReply = sanitizeAssistantReply(streamedContent, strings.error);
            
            if (currentRequestIdRef.current !== requestId) {
              return;
            }
            
            // Update final message
            setMessages((prev) => {
              if (currentRequestIdRef.current !== requestId) {
                return prev;
              }
              return prev.map((msg) =>
                msg.id === streamingMessageId
                  ? { ...msg, content: assistantReply, isStreaming: false }
                  : msg
              );
            });
            
            // If voice didn't start, start it now
            if (isVoiceMessage && !voiceStarted) {
              playAudioResponse(assistantReply).catch(() => {
                setIsPlayingAudio(false);
                setVoiceStatus('');
              });
            }
            
            return;
          } else {
            // Non-voice: regular streaming
            for await (const chunk of analyzeMedicalImageStream(currentImage, imagePrompt, language)) {
              if (currentRequestIdRef.current !== requestId) {
                return;
              }
              
              streamedContent += chunk;
              
              setMessages((prev) => {
                if (currentRequestIdRef.current !== requestId) {
                  return prev;
                }
                return prev.map((msg) =>
                  msg.id === streamingMessageId
                    ? { ...msg, content: streamedContent, isStreaming: true }
                    : msg
                );
              });
              
              setTimeout(() => scrollToBottom(), 50);
            }
            
            assistantReply = sanitizeAssistantReply(streamedContent, strings.error);
            
            if (currentRequestIdRef.current !== requestId) {
              return;
            }
            
            setMessages((prev) => {
              if (currentRequestIdRef.current !== requestId) {
                return prev;
              }
              return prev.map((msg) =>
                msg.id === streamingMessageId
                  ? { ...msg, content: assistantReply, isStreaming: false }
                  : msg
              );
            });
            
            return;
          }
        } catch (streamError) {
          if (currentRequestIdRef.current === requestId) {
            setMessages((prev) => {
              return prev.map((msg) =>
                msg.id === streamingMessageId
                  ? { ...msg, content: strings.error, isStreaming: false }
                  : msg
              );
            });
          }
          throw streamError;
        }
      } else if (hasDocument && currentDocument) {
        const question = trimmedText || strings.defaultPdfQuestion;
        await processPdfWithQuestion(currentDocument, question, requestId);
        // Only clear loading if this is still the current request
        if (currentRequestIdRef.current === requestId) {
          setIsLoading(false);
          setAttachedDocument(null);
          scrollToBottom();
        }
        return;
      } else if (followUpTarget) {
        await analyzeAzurePdfContent(followUpTarget, trimmedText);
        setIsLoading(false);
        scrollToBottom();
        return;
      } else if (hasText) {
        // Check for mood or prediction requests and detect date range
        const { isMoodRequest, isPredictionRequest, dateRange } = checkForMoodOrPredictionRequest(trimmedText);
        
        if (isMoodRequest || isPredictionRequest) {
          // Check if request is still current before adding loading message
          if (currentRequestIdRef.current === requestId) {
            setMessages((prev) => [
              ...prev,
              { id: `ai-loading-${requestId}`, role: 'assistant', content: isMoodRequest ? strings.moodAnalysis : strings.medicalPrediction },
            ]);
          }
          
          // Simply pass the dateRange - data fetching and filtering happens inside the functions
          if (isMoodRequest) {
            assistantReply = await analyzeMoodFromMedicalData(dateRange);
          } else {
            assistantReply = await generateMedicalPrediction(dateRange);
          }
          
          // Check if request is still current before using the reply
          if (currentRequestIdRef.current !== requestId) {
            return;
          }
        } else {
          // STREAMING: Use streaming API for real-time text updates
          let prompt = trimmedText;
          
          // Create streaming message immediately
          const streamingMessageId = `ai-streaming-${requestId}`;
          setMessages((prev) => {
            if (currentRequestIdRef.current !== requestId) {
              return prev;
            }
            return [
              ...prev,
              { id: streamingMessageId, role: 'assistant', content: '', isStreaming: true },
            ];
          });
          
          // Clear loading state immediately - streaming will show progress
          setIsLoading(false);
          
          let streamedContent = '';
          let voiceTextAccumulator = '';
          let voiceStarted = false;
          
          try {
            // Try streaming first
            for await (const chunk of getMedicalDiagnosisStream(prompt, [], language, 800)) {
              // Check if request is still current
              if (currentRequestIdRef.current !== requestId) {
                return;
              }
              
              streamedContent += chunk;
              voiceTextAccumulator += chunk;
              
              // Start voice playback early (after 50 chars) for voice messages
              if (isVoiceMessage && !voiceStarted && voiceTextAccumulator.length > 50) {
                voiceStarted = true;
                // Start playing voice in background as text streams
                playAudioResponse(voiceTextAccumulator).catch((err) => {
                  if (__DEV__) {
                    console.error('Voice playback error:', err);
                  }
                  setIsPlayingAudio(false);
                  setVoiceStatus('');
                });
              }
              
              // Update message in real-time
              setMessages((prev) => {
                if (currentRequestIdRef.current !== requestId) {
                  return prev;
                }
                return prev.map((msg) =>
                  msg.id === streamingMessageId
                    ? { ...msg, content: streamedContent, isStreaming: true }
                    : msg
                );
              });
              
              // Auto-scroll as content streams
              setTimeout(() => scrollToBottom(), 50);
            }
            
            // Finalize message after streaming completes
            assistantReply = sanitizeAssistantReply(streamedContent, strings.error);
            
            // Check if request is still current
            if (currentRequestIdRef.current !== requestId) {
              return;
            }
            
            // Update final message without streaming flag
            setMessages((prev) => {
              if (currentRequestIdRef.current !== requestId) {
                return prev;
              }
              return prev.map((msg) =>
                msg.id === streamingMessageId
                  ? { ...msg, content: assistantReply, isStreaming: false }
                  : msg
              );
            });
            
            // If voice didn't start early, start it now
            if (isVoiceMessage && !voiceStarted && currentRequestIdRef.current === requestId) {
              playAudioResponse(assistantReply).catch((err) => {
                if (__DEV__) {
                  console.error('Voice playback error:', err);
                }
                setIsPlayingAudio(false);
                setVoiceStatus('');
              });
            }
            
            return; // Exit early since we handled streaming
          } catch (streamError) {
            // Streaming error - show error message
            if (currentRequestIdRef.current === requestId) {
              setMessages((prev) => {
                return prev.map((msg) =>
                  msg.id === streamingMessageId
                    ? { ...msg, content: strings.error, isStreaming: false }
                    : msg
                );
              });
            }
            throw streamError;
          }
        }
      }

      // Only add response if this is still the current request (for non-streaming paths)
      if (currentRequestIdRef.current !== requestId) {
        return;
      }
      
      if (assistantReply) {
        setMessages((prev) => {
          // Double-check request ID before adding message
          if (currentRequestIdRef.current !== requestId) {
            return prev;
          }
          return [
            ...prev,
            { id: `ai-${requestId}`, role: 'assistant', content: assistantReply },
          ];
        });

        // Clear loading state BEFORE playing audio
        setIsLoading(false);
        
        if (isVoiceMessage && currentRequestIdRef.current === requestId) {
          // OPTIMIZED: Play audio asynchronously without blocking UI
          playAudioResponse(assistantReply).catch((err) => {
            // Only log in development
            if (__DEV__) {
              console.error('Voice playback error:', err);
            }
            setIsPlayingAudio(false);
            setVoiceStatus('');
          });
        }
      } else {
        // If no reply, show error message (only if still current request)
        if (currentRequestIdRef.current === requestId) {
          setIsLoading(false);
          setMessages((prev) => [
            ...prev,
            { id: `ai-error-${requestId}`, role: 'assistant', content: strings.error },
          ]);
        }
      }
    } catch (err) {
      // Only log in development
      if (__DEV__) {
        console.error('Chat error:', err);
      }
      // Only add error if this is still the current request
      if (currentRequestIdRef.current === requestId) {
        setMessages((prev) => [
          ...prev,
          { id: `ai-error-${requestId}`, role: 'assistant', content: strings.error },
        ]);
      }
    } finally {
      // Only clear loading if this is still the current request
      if (currentRequestIdRef.current === requestId) {
        setIsLoading(false);
        setAttachedDocument(null);
        scrollToBottom();
      }
    }
  };

  const processPdfWithQuestion = async (document, question, requestId = null) => {
    // Only add progress message if we have a request ID and it's still current
    if (requestId && currentRequestIdRef.current === requestId) {
      setMessages((prev) => [
        ...prev,
        { id: `pdf-progress-${requestId}`, role: 'assistant', content: strings.pdfProcessing(document.name) },
      ]);
    }

    try {
      const analysisResult = await medicalAPI.analyzePdfWithAzure(document);
      
      // Check if request is still current
      if (requestId && currentRequestIdRef.current !== requestId) {
        console.log('Ignoring stale PDF processing - new request was sent');
        return;
      }
      
      if (!analysisResult?.extractedText) {
        if (requestId && currentRequestIdRef.current === requestId) {
          setMessages((prev) => [
            ...prev,
            { id: `pdf-empty-${requestId}`, role: 'assistant', content: strings.pdfNoContent },
          ]);
        }
        return;
      }

      // Increase content limit for better analysis
      const limitedContent = analysisResult.extractedText.length > 12000
        ? `${analysisResult.extractedText.slice(0, 12000)}\n\n[Truncated for processing - showing first 12000 characters]`
        : analysisResult.extractedText;

      let pdfPrompt = language === 'ar'
        ? `أنت مساعد عافية عام تلخّص مستنداً بعنوان "${document.name}" بلغة بسيطة. لا تشخّص ولا تقدّم نصائح علاجية أو دوائية.

**مهم جداً:**
- استخدم فقط محتوى المستند المقدم أدناه
- قدم تحليلاً واضحاً ومنظماً ومنسقاً
- استخدم تنسيق Markdown للتنظيم (عناوين، قوائم، فقرات)
- أجب باللغة العربية فقط

**محتوى المستند:**
${limitedContent}

**سؤال المستخدم:**
${question || 'يرجى تلخيص هذا المستند بلغة بسيطة'}

**المطلوب:**
قدّم ملخصاً واضحاً ومنظماً يتضمن:
1. **ملخص تنفيذي**: ملخص سريع للمستند (2-3 جمل)
2. **النتائج الرئيسية**: قائمة منظمة بالنتائج المهمة من المستند
3. **التفاصيل المهمة**: شرح تفصيلي للنتائج والقياسات المهمة
4. **ملاحظات**: أي ملاحظات مذكورة في المستند، مع اقتراح مراجعة مختص مؤهل لأي استفسار

استخدم تنسيق Markdown واضح مع العناوين (##) والقوائم (-) والفقرات. لا تضع نقاطاً أو شرطات بدون نص (مثل "..."). إذا لم تجد معلومة محددة، اكتب "غير مذكور في المستند" بدلاً من تركها فارغة. تأكد من أن النص منسق بشكل صحيح وسهل القراءة.`
        : `You are a general wellness assistant summarizing a document titled "${document.name}" in plain language. Do not diagnose or give treatment or medicine advice.

**IMPORTANT:**
- Use ONLY the document content provided below
- Provide a clear, structured, and well-formatted analysis
- Use Markdown formatting for organization (headings, lists, paragraphs)
- Respond in English only

**Document Content:**
${limitedContent}

**User Question:**
${question || 'Please summarize this document in simple language'}

**Required:**
Provide a clear, well-organized summary that includes:
1. **Executive Summary**: Quick summary of the document (2-3 sentences)
2. **Key Findings**: Organized list of important results from the document
3. **Important Details**: Detailed explanation of significant results and measurements
4. **Notes**: Any notes stated in the document, and a suggestion to review it with a qualified professional

Use clear Markdown formatting with headings (##), lists (-), and paragraphs. Do not use placeholder bullets or ellipses (e.g., "- ..."). If a detail is not in the document, say "Not specified in the document" instead of leaving it blank. Ensure the text is properly formatted and easy to read.`;

      // Use higher token limit for PDF analysis
      // STREAMING: Use streaming for PDF analysis
      const streamingMessageId = `pdf-streaming-${requestId}`;
      if (requestId && currentRequestIdRef.current === requestId) {
        // Remove progress message and add streaming message
        setMessages((prev) => {
          return prev
            .filter(msg => msg.id !== `pdf-progress-${requestId}`)
            .concat([{ id: streamingMessageId, role: 'assistant', content: '', isStreaming: true }]);
        });
      }
      
      let streamedContent = '';
      
      try {
        for await (const chunk of getMedicalDiagnosisStream(pdfPrompt, [], language, 2000)) {
          if (requestId && currentRequestIdRef.current !== requestId) {
            return;
          }
          
          streamedContent += chunk;
          
          if (requestId && currentRequestIdRef.current === requestId) {
            setMessages((prev) => {
              return prev.map((msg) =>
                msg.id === streamingMessageId
                  ? { ...msg, content: streamedContent, isStreaming: true }
                  : msg
              );
            });
          }
          
          setTimeout(() => scrollToBottom(), 50);
        }
        
        const safeReply = sanitizeAssistantReply(streamedContent, strings.pdfNoContent);
        
        if (requestId && currentRequestIdRef.current !== requestId) {
          return;
        }
        
        if (requestId && currentRequestIdRef.current === requestId) {
          setMessages((prev) => {
            return prev.map((msg) =>
              msg.id === streamingMessageId
                ? { ...msg, content: `**${strings.pdfAnalysisTitle(document.name)}**\n\n${safeReply}`, isStreaming: false, azureData: analysisResult, pdfName: document.name }
                : msg
            );
          });
        }
      } catch (pdfStreamError) {
        if (requestId && currentRequestIdRef.current === requestId) {
          setMessages((prev) => {
            return prev.map((msg) =>
              msg.id === streamingMessageId
                ? { ...msg, content: strings.pdfProcessingFailed, isStreaming: false }
                : msg
            );
          });
        }
        throw pdfStreamError;
      }
    } catch (error) {
      console.error('PDF processing error:', error);
      // Only add error if request is still current
      if (requestId && currentRequestIdRef.current === requestId) {
        const message = error?.message?.includes('10MB') ? strings.pdfTooLarge : strings.pdfProcessingFailed;
        setMessages((prev) => [
          ...prev,
          { id: `pdf-error-${requestId}`, role: 'assistant', content: message },
        ]);
      }
    }
  };

  const analyzeAzurePdfContent = async (analysisMessage, question, requestId = null) => {
    try {
      const { azureData, pdfName } = analysisMessage;
      if (!azureData?.extractedText) {
        // Only add error if request is still current
        if (requestId && currentRequestIdRef.current === requestId) {
          setMessages((prev) => [
            ...prev,
            { id: `pdf-followup-error-${requestId}`, role: 'assistant', content: strings.pdfNoContent },
          ]);
        }
        return;
      }

      const limitedContent = azureData.extractedText.length > 12000
        ? `${azureData.extractedText.slice(0, 12000)}\n\n[Truncated for processing - showing first 12000 characters]`
        : azureData.extractedText;

      let prompt = language === 'ar'
        ? `لقد قمت سابقاً بتلخيص ملف PDF بعنوان "${pdfName}". لدى المستخدم سؤال متابعة. أجب باستخدام محتوى المستند فقط.

**مهم جداً:**
- استخدم فقط محتوى المستند المقدم أدناه
- قدم إجابة واضحة ومنظمة ومنسقة
- استخدم تنسيق Markdown للتنظيم
- أجب باللغة العربية فقط

**محتوى المستند:**
${limitedContent}

**سؤال المتابعة:**
${question}

**المطلوب:**
قدّم إجابة عامة واضحة ومنظمة تستند إلى محتوى المستند دون تشخيص. استخدم تنسيق Markdown واضح مع العناوين والقوائم والفقرات.`
        : `You previously summarized a PDF titled "${pdfName}". The user has a follow-up question. Respond using ONLY the PDF content below.

**IMPORTANT:**
- Use ONLY the document content provided below
- Provide a clear, structured, and well-formatted answer
- Use Markdown formatting for organization
- Respond in English only

**Document Content:**
${limitedContent}

**Follow-up Question:**
${question}

**Required:**
Provide a clear, general, well-organized answer based on the document content, without diagnosis. Use clear Markdown formatting with headings, lists, and paragraphs.`;

      // Use higher token limit for PDF follow-up analysis
      const assistantReply = await getMedicalDiagnosis(prompt, [], language, 2000);
      
      // Check if request is still current before adding response
      if (requestId && currentRequestIdRef.current !== requestId) {
        console.log('Ignoring stale PDF follow-up response - new request was sent');
        return;
      }
      
      const safeReply = sanitizeAssistantReply(assistantReply, strings.pdfProcessingFailed);
      if (requestId && currentRequestIdRef.current === requestId) {
        setMessages((prev) => [
          ...prev,
          {
            id: `pdf-followup-${requestId}`,
            role: 'assistant',
            content: `**${strings.pdfFollowUpTitle(pdfName)}**\n\n${strings.pdfFollowUpIntro}\n\n${safeReply}`,
            azureData,
            pdfName,
          },
        ]);
      }
    } catch (error) {
      console.error('PDF follow-up error:', error);
      // Only add error if request is still current
      if (requestId && currentRequestIdRef.current === requestId) {
        setMessages((prev) => [
          ...prev,
          { id: `pdf-followup-error-${requestId || Date.now()}`, role: 'assistant', content: strings.pdfProcessingFailed },
        ]);
      }
    }
  };

  // Voice recording
  const startRecording = async () => {
    try {
      const permission = await Audio.requestPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert(strings.audioPermissionTitle, strings.audioPermissionMessage);
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording: newRecording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );

      setRecording(newRecording);
      setIsRecording(true);
      setVoiceStatus(strings.voiceRecording);
    } catch (error) {
      console.error('Start recording error:', error);
      Alert.alert(strings.error);
      setIsRecording(false);
      setRecording(null);
      setVoiceStatus('');
    }
  };

  const stopRecording = async () => {
    try {
      if (!recording) {
        setIsRecording(false);
        setVoiceStatus('');
        return;
      }

      let uri = null;
      try {
        await recording.stopAndUnloadAsync();
        uri = recording.getURI();
      } catch (stopError) {
        console.error('Error stopping recording:', stopError);
        setRecording(null);
        setIsRecording(false);
        setVoiceStatus(strings.error);
        setTimeout(() => setVoiceStatus(''), 2000);
        return;
      }

      setRecording(null);
      setIsRecording(false);

      // Change audio mode back to playback mode - CRITICAL for all phones
      // OPTIMIZED: Set audio mode asynchronously without blocking
      Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      }).catch(() => {
        // Ignore errors - continue processing
      });

      if (!uri) {
        setVoiceStatus(strings.voiceNoSpeech);
        setTimeout(() => setVoiceStatus(''), 2000);
        return;
      }

      setVoiceStatus(strings.voiceProcessing);
      
      try {
        const transcription = await transcribeAudio(uri);

        if (!transcription || transcription.trim().length === 0) {
          setVoiceStatus(strings.voiceNoSpeech);
          setTimeout(() => setVoiceStatus(''), 2000);
          return;
        }

        await handleSendMessage(transcription, true);
        setVoiceStatus('');
      } catch (transcriptionError) {
        console.error('Transcription error:', transcriptionError);
        setVoiceStatus(language === 'ar' ? 'خطأ في تحويل الصوت إلى نص' : 'Error converting speech to text');
        setTimeout(() => setVoiceStatus(''), 3000);
      }
    } catch (error) {
      console.error('Stop recording error:', error);
      setVoiceStatus(strings.error);
      setTimeout(() => setVoiceStatus(''), 2000);
    } finally {
      setIsRecording(false);
    }
  };

  const transcribeAudio = async (uri) => {
    try {
      const formData = new FormData();
      formData.append('file', { 
        uri, 
        type: Platform.OS === 'ios' ? 'audio/m4a' : 'audio/mpeg', 
        name: Platform.OS === 'ios' ? 'voice_message.m4a' : 'voice_message.mp3' 
      });
      formData.append('model', 'whisper-1');
      formData.append('language', language === 'ar' ? 'ar' : 'en');
      formData.append('response_format', 'json');

      // OPTIMIZED: Add timeout and use AbortController for faster failure
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

      const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { 
          Authorization: `Bearer ${OPENAI_API_KEY}`,
          'Content-Type': 'multipart/form-data',
        },
        body: formData,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        if (__DEV__) {
          console.error('Transcription error:', errorText);
        }
        throw new Error(`Transcription failed: ${response.status}`);
      }

      const data = await response.json();
      const transcribedText = (data?.text || '').trim();
      
      if (!transcribedText) {
        throw new Error('No speech detected in audio');
      }
      
      return transcribedText;
    } catch (error) {
      if (error.name === 'AbortError') {
        throw new Error('Transcription timeout. Please try again.');
      }
      if (__DEV__) {
        console.error('Audio transcription error:', error);
      }
      throw error;
    }
  };

  // Speech system - bulletproof
  const speakText = useCallback((text, options) => {
    return new Promise((resolve, reject) => {
      if (!text || typeof text !== 'string' || text.trim().length === 0) {
        resolve();
        return;
      }

      let finished = false;
      const timeoutId = setTimeout(() => {
        if (!finished) {
          finished = true;
          Speech.stop();
          resolve();
        }
      }, 30000);

      const callbacks = {
        onDone: () => {
          if (finished) return;
          finished = true;
          clearTimeout(timeoutId);
          speechRef.current.isActive = false;
          resolve();
        },
        onStopped: () => {
          if (finished) return;
          finished = true;
          clearTimeout(timeoutId);
          speechRef.current.isActive = false;
          resolve();
        },
        onError: (error) => {
          if (finished) return;
          finished = true;
          clearTimeout(timeoutId);
          speechRef.current.isActive = false;
          reject(error || new Error('Speech synthesis failed'));
        },
      };

      // OPTIMIZED: Remove blocking delays - call immediately
      Speech.stop().catch(() => {
        // Ignore stop errors - continue anyway
      });
      
      // OPTIMIZED: Use requestAnimationFrame for immediate execution without blocking
      requestAnimationFrame(() => {
        try {
          const speechOptions = { ...options, ...callbacks };
          Speech.speak(text.trim(), speechOptions);
          speechRef.current.isActive = true;
          speechRef.current.timeoutId = timeoutId;
        } catch (err) {
          clearTimeout(timeoutId);
          finished = true;
          speechRef.current.isActive = false;
          reject(err);
        }
      });
    });
  }, []);

  // Convert English digits to Arabic numerals for proper TTS pronunciation
  const convertDigitsToArabic = useCallback((text) => {
    if (!text) return text;
    
    // Map English digits to Arabic-Indic numerals (٠-٩)
    const digitMap = {
      '0': '٠', '1': '١', '2': '٢', '3': '٣', '4': '٤',
      '5': '٥', '6': '٦', '7': '٧', '8': '٨', '9': '٩'
    };
    
    // Replace all English digits with Arabic numerals
    return text.replace(/\d/g, (digit) => digitMap[digit] || digit);
  }, []);

  // Normalize Arabic text for better TTS compatibility
  const normalizeArabicText = useCallback((text) => {
    if (!text) return text;
    
    // First convert digits to Arabic numerals
    let normalized = convertDigitsToArabic(text);
    
    // Remove markdown formatting that might interfere with TTS
    normalized = normalized
      .replace(/\*\*/g, '')           // Remove bold markers
      .replace(/\*/g, '')              // Remove italic markers
      .replace(/#{1,6}\s/g, '')        // Remove markdown headers
      .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1') // Convert links to text
      .replace(/\n{3,}/g, '\n\n')      // Normalize multiple newlines
      .trim();
    
    // Ensure proper Arabic text spacing
    normalized = normalized
      .replace(/\s+/g, ' ')            // Normalize spaces
      .replace(/\s*([،؛:])/g, '$1')    // Remove spaces before Arabic punctuation
      .replace(/([،؛:])\s*/g, '$1 ')   // Add space after Arabic punctuation
      .trim();
    
    return normalized;
  }, [convertDigitsToArabic]);

  // SIMPLIFIED & ROBUST ARABIC SPEECH SYSTEM - No Promise wrappers, direct calls
  const speakArabicText = useCallback(async (text, options = {}) => {
    // Normalize text first
    const normalizedText = normalizeArabicText(text);
    if (!normalizedText || normalizedText.trim().length === 0) {
      setIsPlayingAudio(false);
      setVoiceStatus('');
      return;
    }
    
    // Setup audio mode
    try {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });
      await new Promise((r) => setTimeout(r, Platform.OS === 'android' ? 500 : 200));
    } catch (e) {
      await new Promise((r) => setTimeout(r, Platform.OS === 'android' ? 500 : 200));
    }
    
    // Stop any existing speech
    try {
      await Speech.stop();
      await new Promise((r) => setTimeout(r, 300));
    } catch (e) {
      // Ignore
    }
    
    // Chunk long text
    const MAX_CHUNK = Platform.OS === 'android' ? 1500 : 2500;
    const chunks = [];
    if (normalizedText.length > MAX_CHUNK) {
      const sentences = normalizedText.split(/([.!?؟]\s+)/);
      let current = '';
      for (const s of sentences) {
        if ((current + s).length <= MAX_CHUNK) {
          current += s;
        } else {
          if (current.trim()) chunks.push(current.trim());
          current = s;
        }
      }
      if (current.trim()) chunks.push(current.trim());
    } else {
      chunks.push(normalizedText);
    }
    
    // Simple state tracking
    let currentChunkIndex = 0;
    let speechActive = false;
    
    // Arabic variants - try most common first
    const variants = [
      { code: 'ar-SA', rate: 0.7 },
      { code: 'ar-EG', rate: 0.75 },
      { code: 'ar', rate: 0.75 },
      { code: 'ar-AE', rate: 0.75 },
      { code: 'ar-JO', rate: 0.75 },
    ];
    
    // Simple speak function - no Promise wrapper
    const speakChunk = (chunk, variant, chunkIndex) => {
      const isLast = chunkIndex === chunks.length - 1;
      
      const config = {
        language: variant.code,
        rate: Platform.OS === 'android' ? variant.rate : variant.rate * 0.9,
        pitch: 1.0,
        volume: 1.0,
        onStart: () => {
          speechActive = true;
          setIsPlayingAudio(true);
        },
        onDone: () => {
          speechActive = false;
          if (isLast) {
            setIsPlayingAudio(false);
            setVoiceStatus('');
            options.onDone && options.onDone();
          } else {
            // Speak next chunk after short delay
            setTimeout(() => {
              if (currentChunkIndex < chunks.length - 1) {
                currentChunkIndex++;
                speakChunk(chunks[currentChunkIndex], variant, currentChunkIndex);
              }
            }, Platform.OS === 'android' ? 400 : 300);
          }
        },
        onStopped: () => {
          speechActive = false;
          setIsPlayingAudio(false);
          setVoiceStatus('');
          options.onStopped && options.onStopped();
        },
        onError: (err) => {
          speechActive = false;
          // Try next variant if this one fails
          const variantIndex = variants.indexOf(variant);
          if (variantIndex < variants.length - 1) {
            setTimeout(() => {
              speakChunk(chunk, variants[variantIndex + 1], chunkIndex);
            }, 500);
          } else {
            setIsPlayingAudio(false);
            setVoiceStatus('');
            options.onError && options.onError(err);
          }
        },
      };
      
      try {
        Speech.speak(chunk, config);
      } catch (err) {
        // Try next variant
        const variantIndex = variants.indexOf(variant);
        if (variantIndex < variants.length - 1) {
          setTimeout(() => {
            speakChunk(chunk, variants[variantIndex + 1], chunkIndex);
          }, 500);
        } else {
          setIsPlayingAudio(false);
          setVoiceStatus('');
          options.onError && options.onError(err);
        }
      }
    };
    
    // Start with first variant
    setIsPlayingAudio(true);
    speakChunk(chunks[0], variants[0], 0);
  }, [normalizeArabicText]);

  const playAudioResponse = useCallback(async (text) => {
    // Removed console.logs for performance
    
    if (!text || typeof text !== 'string' || text.trim().length === 0) {
      setIsPlayingAudio(false);
      setVoiceStatus('');
      return;
    }

    try {
      // OPTIMIZED: Set audio mode asynchronously without blocking
      Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      }).catch(() => {
        // Ignore errors - continue anyway
      });

      // OPTIMIZED: Stop any existing speech without blocking
      Speech.stop().catch(() => {
        // Ignore stop errors
      });

      setIsPlayingAudio(true);
      const playingText = language === 'ar' 
        ? 'جاري تشغيل رد الذكاء الاصطناعي... (انقر للإيقاف)'
        : 'Playing AI response... (Tap to stop)';
      setVoiceStatus(playingText);

      // For Arabic, use the normalized text (with Arabic numerals)
      // For English, use basic cleaning
      const cleanText = language === 'ar' 
        ? text.trim() // speakArabicText will normalize it internally
        : text
            .replace(/\*\*/g, '')
            .replace(/\*/g, '')
            .replace(/#{1,6}\s/g, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();

      if (!cleanText || cleanText.length === 0) {
        setIsPlayingAudio(false);
        setVoiceStatus('');
        return;
      }

      if (language === 'ar') {
        // Arabic - use simplified system
        speakArabicText(cleanText, {
          onDone: () => {
            setIsPlayingAudio(false);
            setVoiceStatus('');
          },
          onStopped: () => {
            setIsPlayingAudio(false);
            setVoiceStatus('');
          },
          onError: () => {
            setIsPlayingAudio(false);
            setVoiceStatus('');
          }
        });
      } else {
        // English - simple direct call
        const englishConfig = {
          language: 'en-US',
          pitch: 1.0,
          rate: 0.85,
          volume: 1.0,
          onStart: () => setIsPlayingAudio(true),
          onDone: () => {
            setIsPlayingAudio(false);
            setVoiceStatus('');
          },
          onStopped: () => {
            setIsPlayingAudio(false);
            setVoiceStatus('');
          },
          onError: () => {
            setIsPlayingAudio(false);
            setVoiceStatus('');
            // Try fallback
            try {
              Speech.speak(cleanText, { language: 'en-GB', rate: 0.85 });
            } catch (e) {
              // Ignore
            }
          }
        };
        
        try {
          Speech.speak(cleanText, englishConfig);
        } catch (e) {
          // Try fallback
          try {
            Speech.speak(cleanText, { language: 'en-GB', rate: 0.85, ...englishConfig });
          } catch (e2) {
            setIsPlayingAudio(false);
            setVoiceStatus('');
          }
        }
      }
    } catch (speechError) {
      // Only log in development
      if (__DEV__) {
        console.error('Speech playback failed:', speechError);
      }
      setIsPlayingAudio(false);
      setVoiceStatus('');
      // Last resort: try simple speech call
      try {
        const fallbackLang = language === 'ar' ? 'ar' : 'en-US';
        Speech.speak(text.substring(0, 500), { language: fallbackLang, rate: 0.8 });
      } catch (finalError) {
        // Only log in development
        if (__DEV__) {
          console.error('All speech attempts failed:', finalError);
        }
      }
    }
  }, [language, speakText, speakArabicText]);

  const stopAudio = useCallback(async () => {
    try {
      await Speech.stop();
      if (speechRef.current.timeoutId) {
        clearTimeout(speechRef.current.timeoutId);
      }
      speechRef.current.isActive = false;
      setIsPlayingAudio(false);
      setVoiceStatus('');
    } catch (error) {
      console.error('Error stopping audio:', error);
      speechRef.current.isActive = false;
      setIsPlayingAudio(false);
      setVoiceStatus('');
    }
  }, []);

  // Image picker
  const pickImage = async () => {
    try {
      Keyboard.dismiss(); // Dismiss keyboard before picking image
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permissionResult.granted === false) {
        Alert.alert(strings.imagePermissionTitle, strings.imagePermissionMessage);
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]) {
        setSelectedImage(result.assets[0].uri);
        setAttachedDocument(null);
      }
    } catch (error) {
      console.error('Error picking image:', error);
      Alert.alert(strings.imagePermissionTitle, strings.imageError);
    }
  };

  // Document picker
  const pickDocument = async () => {
    try {
      Keyboard.dismiss(); // Dismiss keyboard before picking document
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      const mimeType = asset.mimeType || asset.type || 'application/pdf';
      if (!mimeType.toLowerCase().includes('pdf')) {
        Alert.alert(strings.imagePermissionTitle, strings.documentError);
        return;
      }

      const document = {
        uri: asset.uri,
        name: asset.name || 'document.pdf',
        mimeType,
        type: mimeType,
        size: asset.size || 0,
      };

      setAttachedDocument(document);
      setPdfPreviewUri(asset.uri);
      setSelectedImage(null);
    } catch (error) {
      console.error('Error picking document:', error);
      Alert.alert(strings.imagePermissionTitle, strings.documentPickError);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {/* Fixed Header - Outside KeyboardAvoidingView */}
      <View style={styles.headerWrapper}>
        <SharedHeader
          title="AI Chatbot"
          showBackButton
          onBackPress={() => navigation.goBack()}
          isMainTab={false}
          disableSafeArea={true}
          language={language}
          onLanguageChange={(lang) => {
            if (isPlayingAudio) stopAudio();
            setLanguage(lang);
          }}
          languageStrings={strings}
          rightIcons={[
            { icon: 'image', onPress: pickImage },
            { icon: 'picture-as-pdf', onPress: pickDocument },
            { icon: 'favorite', onPress: () => setShowVitalsModal(true) },
            { icon: 'analytics', onPress: () => setShowDetailedModal(true) },
          ]}
        />
      </View>
      
      {/* Content with KeyboardAvoidingView */}
      <KeyboardAvoidingView 
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <View style={styles.content}>
          {/* Messages */}
          <ScrollView
            ref={scrollViewRef}
            style={styles.messagesContainer}
            contentContainerStyle={[
              styles.messagesContent,
              language === 'ar' && styles.messagesContentRTL
            ]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={true}
            scrollEnabled={true}
            nestedScrollEnabled={true}
          >
            {messages.map((message, index) => (
              <ChatMessage 
                key={`${message.id}-${index}`} 
                message={message} 
                language={language} 
              />
            ))}
            {isLoading && (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="small" color={GlobalColors.primary} />
                <Text style={styles.loadingText}>{strings.thinking}</Text>
              </View>
            )}
            {(voiceStatus || isPlayingAudio) ? (
              <View style={styles.voiceStatusContainer}>
                {!isPlayingAudio && <ActivityIndicator size="small" color={GlobalColors.primary} />}
                <Text style={styles.voiceStatusText}>
                  {isPlayingAudio 
                    ? (language === 'ar' ? 'جاري تشغيل رد الذكاء الاصطناعي... (انقر للإيقاف)' : 'Playing AI response... (Tap to stop)')
                    : (voiceStatus || (language === 'ar' ? 'جاري المعالجة...' : 'Processing...'))
                  }
                </Text>
                {isPlayingAudio && (
                  <TouchableOpacity style={styles.stopAudioButton} onPress={stopAudio}>
                    <MaterialIcons name="stop" size={20} color="#fff" />
                  </TouchableOpacity>
                )}
              </View>
            ) : null}
          </ScrollView>

          {/* PDF Preview Modal */}
          <Modal
            visible={showPdfPreview}
            animationType="slide"
            onRequestClose={() => setShowPdfPreview(false)}
          >
            <SafeAreaView style={styles.pdfModalContainer}>
              <View style={[styles.pdfModalHeader, language === 'ar' && styles.pdfModalHeaderRTL]}>
                {language === 'ar' ? (
                  <>
                    <TouchableOpacity
                      style={styles.closePdfButton}
                      onPress={() => setShowPdfPreview(false)}
                    >
                      <MaterialIcons name="close" size={24} color="#fff" />
                    </TouchableOpacity>
                    <Text style={[styles.pdfModalTitle, language === 'ar' && styles.pdfModalTitleRTL]}>
                      {attachedDocument?.name || strings.documentPreviewLabel}
                    </Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.pdfModalTitle}>
                      {attachedDocument?.name || strings.documentPreviewLabel}
                    </Text>
                    <TouchableOpacity
                      style={styles.closePdfButton}
                      onPress={() => setShowPdfPreview(false)}
                    >
                      <MaterialIcons name="close" size={24} color="#fff" />
                    </TouchableOpacity>
                  </>
                )}
              </View>
              {pdfPreviewUri && (
                WebView ? (
                  <WebView
                    source={{ uri: pdfPreviewUri }}
                    style={styles.pdfWebView}
                    startInLoadingState={true}
                    renderLoading={() => (
                      <View style={styles.pdfLoadingContainer}>
                        <ActivityIndicator size="large" color={GlobalColors.primary} />
                        <Text style={styles.pdfLoadingText}>
                          {language === 'ar' ? 'جاري تحميل ملف PDF...' : 'Loading PDF...'}
                        </Text>
                      </View>
                    )}
                  />
                ) : (
                  <View style={styles.pdfLoadingContainer}>
                    <MaterialIcons name="picture-as-pdf" size={64} color={GlobalColors.primary} />
                    <Text style={styles.pdfLoadingText}>
                      {language === 'ar' ? 'للعرض الكامل، يرجى فتح ملف PDF في تطبيق خارجي' : 'For full preview, please open PDF in external app'}
                    </Text>
                    <TouchableOpacity
                      style={styles.openPdfButton}
                      onPress={async () => {
                        try {
                          const canOpen = await Linking.canOpenURL(pdfPreviewUri);
                          if (canOpen) {
                            await Linking.openURL(pdfPreviewUri);
                          } else {
                            Alert.alert(
                              strings.imagePermissionTitle,
                              language === 'ar' ? 'لا يمكن فتح ملف PDF' : 'Cannot open PDF file'
                            );
                          }
                        } catch (error) {
                          console.error('Error opening PDF:', error);
                        }
                      }}
                    >
                      <Text style={styles.openPdfButtonText}>
                        {language === 'ar' ? 'فتح ملف PDF' : 'Open PDF'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )
              )}
            </SafeAreaView>
          </Modal>

          {/* Input Container */}
          <View 
            ref={inputContainerRef}
            style={[
              styles.inputContainer, 
              { 
                paddingBottom: insets.bottom + 8,
              }
            ]}
          >
            {/* Attachment Preview - Inside input container so it moves with keyboard */}
            {(attachedDocument || selectedImage) && (
              <View 
                style={styles.attachmentBar}
                onStartShouldSetResponder={() => true}
                onTouchStart={() => Keyboard.dismiss()}
              >
                {attachedDocument && (
                  <View style={[styles.documentPreview, language === 'ar' && styles.documentPreviewRTL]}>
                    <View style={[styles.documentInfo, language === 'ar' && styles.documentInfoRTL]}>
                      {language === 'ar' ? (
                        <>
                          <Text style={[styles.documentName, language === 'ar' && styles.documentNameRTL]} numberOfLines={1}>
                            {attachedDocument.name}
                          </Text>
                          <MaterialIcons name="picture-as-pdf" size={20} color={GlobalColors.primary} />
                        </>
                      ) : (
                        <>
                          <MaterialIcons name="picture-as-pdf" size={20} color={GlobalColors.primary} />
                          <Text style={styles.documentName} numberOfLines={1}>
                            {attachedDocument.name}
                          </Text>
                        </>
                      )}
                    </View>
                    <View style={styles.documentActions}>
                      <TouchableOpacity
                        style={styles.removeButton}
                        onPress={() => {
                          Keyboard.dismiss(); // Dismiss keyboard when removing attachment
                          setAttachedDocument(null);
                          setPdfPreviewUri(null);
                        }}
                      >
                        <MaterialIcons name="close" size={18} color="#fff" />
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
                {selectedImage && (
                  <View style={styles.imagePreviewContainer}>
                    <Image 
                      source={{ uri: selectedImage }} 
                      style={styles.previewImage} 
                      resizeMode="contain"
                    />
                    <TouchableOpacity
                      style={[styles.removeImageButton, language === 'ar' && styles.removeImageButtonRTL]}
                      onPress={() => {
                        Keyboard.dismiss(); // Dismiss keyboard when removing attachment
                        setSelectedImage(null);
                      }}
                    >
                      <MaterialIcons name="close" size={18} color="#fff" />
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}
            <View style={[styles.inputRow, language === 'ar' && styles.inputRowRTL]}>
              {language === 'ar' ? (
                <>
                  <TouchableOpacity
                    style={[styles.sendButton, (!input.trim() && !selectedImage && !attachedDocument) && styles.sendButtonDisabled]}
                    onPress={() => handleSendMessage()}
                    disabled={(!input.trim() && !selectedImage && !attachedDocument) || isLoading}
                  >
                    {isLoading ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <MaterialIcons name="send" size={24} color="#fff" />
                    )}
                  </TouchableOpacity>
                  <TextInput
                    style={[styles.textInput, language === 'ar' && styles.textInputRTL]}
                    value={input}
                    onChangeText={setInput}
                    placeholder={strings.placeholder}
                    placeholderTextColor={GlobalColors.mediumGrey}
                    multiline
                    maxLength={1000}
                    blurOnSubmit={false}
                    textAlign={language === 'ar' ? 'right' : 'left'}
                    onFocus={() => {
                      // Ensure proper positioning when focused with attachments
                      if (selectedImage || attachedDocument) {
                        requestAnimationFrame(() => scrollToBottom());
                      }
                    }}
                  />
                  <TouchableOpacity
                    style={[styles.voiceButton, isRecording && styles.voiceButtonRecording, isLoading && styles.voiceButtonDisabled, language === 'ar' && styles.voiceButtonRTL]}
                    onPress={() => (isRecording ? stopRecording() : startRecording())}
                    disabled={isLoading}
                  >
                    <MaterialIcons
                      name={isRecording ? 'stop' : 'keyboard-voice'}
                      size={20}
                      color={isRecording ? '#FFFFFF' : GlobalColors.primary}
                    />
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <TouchableOpacity
                    style={[styles.voiceButton, isRecording && styles.voiceButtonRecording, isLoading && styles.voiceButtonDisabled]}
                    onPress={() => (isRecording ? stopRecording() : startRecording())}
                    disabled={isLoading}
                  >
                    <MaterialIcons
                      name={isRecording ? 'stop' : 'keyboard-voice'}
                      size={20}
                      color={isRecording ? '#FFFFFF' : GlobalColors.primary}
                    />
                  </TouchableOpacity>
                  <TextInput
                    style={styles.textInput}
                    value={input}
                    onChangeText={setInput}
                    placeholder={strings.placeholder}
                    placeholderTextColor={GlobalColors.mediumGrey}
                    multiline
                    maxLength={1000}
                    blurOnSubmit={false}
                    textAlign="left"
                    onFocus={() => {
                      // Ensure proper positioning when focused with attachments
                      if (selectedImage || attachedDocument) {
                        requestAnimationFrame(() => scrollToBottom());
                      }
                    }}
                  />
                  <TouchableOpacity
                    style={[styles.sendButton, (!input.trim() && !selectedImage && !attachedDocument) && styles.sendButtonDisabled]}
                    onPress={() => handleSendMessage()}
                    disabled={(!input.trim() && !selectedImage && !attachedDocument) || isLoading}
                  >
                    {isLoading ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <MaterialIcons name="send" size={24} color="#fff" />
                    )}
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>

          {/* Vitals Modals */}
          <SmallVitalsModal
            isVisible={showVitalsModal}
            onClose={() => setShowVitalsModal(false)}
            isDarkMode={false}
            onSendAnalysisToChat={({ emotion, wellness, language: lang }) => {
              let content = '';
              if (lang === 'ar') {
                content = `الحالة العاطفية: ${emotion}\nالعافية: ${wellness}`;
              } else {
                content = `Emotion: ${emotion}\nWellness Status: ${wellness}`;
              }
              setMessages(prev => [
                ...prev,
                {
                  id: `vitals-analysis-${Date.now()}`,
                  role: 'user',
                  content,
                },
              ]);
            }}
          />
          <DetailedVitalsModal
            isVisible={showDetailedModal}
            onClose={() => setShowDetailedModal(false)}
            language={language}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: GlobalColors.primary, // Match header color for status bar area
  },
  headerWrapper: {
    backgroundColor: GlobalColors.primary,
    zIndex: 1000,
  },
  flex: {
    flex: 1,
    backgroundColor: GlobalColors.background,
  },
  content: {
    flex: 1,
  },
  markdownContainer: {
    paddingVertical: 4,
    alignSelf: 'flex-start',
    flexShrink: 1,
    flexGrow: 0, // Prevent container from growing
    flexDirection: 'row',
    alignItems: 'flex-end',
    width: 'auto', // Use auto width to allow shrinking to content
    minWidth: 0, // Allow shrinking below content size
    flexBasis: 'auto', // Use content-based sizing
  },
  typingCursor: {
    fontSize: 18,
    fontWeight: 'bold',
    marginLeft: 2,
    letterSpacing: 0,
  },
  markdownContainerRTL: {
    alignItems: 'flex-end',
    paddingVertical: 4,
    alignSelf: 'flex-end', // CRITICAL: Right align for Arabic
    flexShrink: 1,
    flexGrow: 0, // Prevent container from growing
    width: 'auto', // Use auto width to allow shrinking to content
    minWidth: 0, // Allow shrinking below content size
    flexBasis: 'auto', // Use content-based sizing
  },
  messagesContainer: {
    flex: 1,
    flexGrow: 1,
    backgroundColor: '#F5F5F5',
  },
  messagesContent: {
    padding: 16,
    paddingBottom: 120, // Extra padding for input container (increased for keyboard)
    paddingTop: 16,
  },
  messagesContentRTL: {
    direction: 'rtl',
  },
  messageContainer: {
    marginBottom: 16, // Better spacing between messages
    marginTop: 0,
    paddingHorizontal: 4,
    width: '100%',
    direction: 'ltr', // Force LTR for message positioning, ignore parent RTL
    minHeight: 20, // Ensure minimum height for separation
  },
  userMessageContainer: {},
  userMessageContainerRTL: {},
  assistantMessageContainer: {},
  assistantMessageContainerRTL: {},
  messageBubble: {
    maxWidth: '80%',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
    flexWrap: 'wrap',
    overflow: 'visible',
    marginBottom: 0,
    marginTop: 0,
    minHeight: 20,
    alignSelf: 'flex-start', // Allow bubble to shrink to content size
    flexShrink: 1, // Allow bubble to shrink below maxWidth
    flexGrow: 0, // Prevent bubble from growing beyond content
    alignItems: 'flex-start', // Prevent children from stretching
    // Don't set width - let it be determined by content naturally
  },
  userMessageBubble: {
    backgroundColor: GlobalColors.primary, // Use app primary color instead of green
    borderWidth: 0,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 4, // WhatsApp-style tail on bottom right
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  userMessageBubbleDynamic: {
    alignSelf: 'flex-end', // Right-align for user messages
    width: 'auto', // Explicitly set to auto for Samsung/Motorola compatibility
    minWidth: 0, // Allow shrinking below content size if needed
    flexBasis: 'auto', // Use content-based sizing
  },
  userMessageBubbleRTL: {
    borderBottomRightRadius: 7.5,
    borderBottomLeftRadius: 2,
  },
  assistantMessageBubble: {
    backgroundColor: '#FFFFFF',
    borderWidth: 0,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomRightRadius: 18,
    borderBottomLeftRadius: 4, // WhatsApp-style tail on bottom left
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  assistantMessageBubbleRTL: {
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 4,
    alignItems: 'flex-end', // CRITICAL: Right align content for Arabic
  },
  messageImage: {
    width: Math.min(SCREEN_WIDTH * 0.65, 300),
    height: Math.min(SCREEN_WIDTH * 0.65, 300), // ensure image renders with a fixed box
    maxWidth: '100%',
    borderRadius: 12,
    marginHorizontal: 4, // equal small borders on both sides
    marginVertical: 6,
    backgroundColor: '#f5f5f5',
    alignSelf: 'flex-start',
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    marginHorizontal: 8,
    marginVertical: 8,
    backgroundColor: '#F8F9FA',
    borderRadius: 16,
  },
  loadingText: {
    marginLeft: 10,
    color: GlobalColors.mediumGrey,
    fontFamily: 'Tajawal-Regular',
    fontSize: 15,
  },
  voiceStatusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#F0F4F8',
    borderRadius: 16,
    marginVertical: 8,
    marginHorizontal: 8,
    borderWidth: 1,
    borderColor: '#E0E8F0',
  },
  voiceStatusText: {
    marginLeft: 10,
    flex: 1,
    fontFamily: 'Tajawal-Regular',
    color: GlobalColors.mediumGrey,
    fontSize: 15,
  },
  stopAudioButton: {
    backgroundColor: GlobalColors.error,
    borderRadius: 18,
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  attachmentBar: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: '#E5E5E5',
  },
  documentPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0F4F8',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#D0D8E0',
  },
  documentPreviewRTL: {
    flexDirection: 'row-reverse',
  },
  documentInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
    minWidth: 0,
  },
  documentInfoRTL: {
    flexDirection: 'row-reverse',
    marginRight: 0,
    marginLeft: 8,
  },
  documentName: {
    marginLeft: 8,
    fontFamily: 'Tajawal-Medium',
    color: GlobalColors.darkGrey,
    fontSize: 14,
    flex: 1,
  },
  documentNameRTL: {
    marginLeft: 0,
    marginRight: 8,
  },
  removeButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: GlobalColors.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imagePreviewContainer: {
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 8,
    backgroundColor: '#f5f5f5',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  previewImage: {
    width: '100%',
    height: Math.min(SCREEN_WIDTH * 0.4, 250),
    backgroundColor: '#f5f5f5',
  },
  removeImageButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: GlobalColors.error,
    borderRadius: 16,
    width: 28,
    height: 28,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  removeImageButtonRTL: {
    right: 'auto',
    left: 8,
  },
  documentActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  viewPdfButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(28,35,47,0.08)',
    gap: 4,
  },
  viewPdfText: {
    fontSize: 12,
    fontFamily: 'Tajawal-Medium',
    color: GlobalColors.primary,
  },
  pdfModalContainer: {
    flex: 1,
    backgroundColor: '#fff',
  },
  pdfModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: GlobalColors.primary,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.2)',
  },
  pdfModalHeaderRTL: {
    flexDirection: 'row-reverse',
  },
  pdfModalTitle: {
    flex: 1,
    fontSize: 16,
    fontFamily: 'Tajawal-Bold',
    color: '#fff',
    marginRight: 12,
  },
  pdfModalTitleRTL: {
    marginRight: 0,
    marginLeft: 12,
  },
  closePdfButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pdfWebView: {
    flex: 1,
  },
  pdfLoadingContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  pdfLoadingText: {
    marginTop: 12,
    fontSize: 14,
    fontFamily: 'Tajawal-Regular',
    color: GlobalColors.mediumGrey,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  openPdfButton: {
    marginTop: 20,
    backgroundColor: GlobalColors.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  openPdfButtonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'Tajawal-Bold',
  },
  inputContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E5E5E5',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 10,
    zIndex: 9999,
    minHeight: 70,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    direction: 'ltr', // Force LTR for input row
    gap: 8,
  },
  inputRowRTL: {
    flexDirection: 'row-reverse',
  },
  iconButton: {
    padding: 8,
    marginRight: 8,
  },
  voiceButton: {
    width: 44,
    height: 44,
    borderWidth: 1.5,
    borderColor: GlobalColors.primary,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  voiceButtonRTL: {
    marginRight: 0,
    marginLeft: 0,
  },
  voiceButtonRecording: {
    backgroundColor: GlobalColors.error,
    borderColor: GlobalColors.error,
  },
  voiceButtonDisabled: {
    opacity: 0.45,
  },
  textInput: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: '#E0E0E0',
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 12,
    maxHeight: 120,
    minHeight: 44,
    fontFamily: 'Tajawal-Regular',
    fontSize: 15,
    lineHeight: 20,
    color: GlobalColors.darkGrey,
    textAlign: 'left', // Force left alignment for text input
    textAlignVertical: 'center',
    backgroundColor: '#F8F8F8',
  },
  textInputRTL: {
    textAlign: 'right',
  },
  sendButton: {
    backgroundColor: GlobalColors.primary,
    borderRadius: 22,
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonRTL: {
    marginLeft: 0,
    marginRight: 0,
  },
  sendButtonDisabled: {
    backgroundColor: GlobalColors.lightGrey,
    opacity: 0.6,
  },
});
