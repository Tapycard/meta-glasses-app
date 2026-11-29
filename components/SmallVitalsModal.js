import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { getMedicalDiagnosis } from '../utils/client-azure';
import { getMedicalDataByCategory, getMedicalVitals, getMedicalDataByDevice } from '../services/api';
import Storage from '../utils/storage';
import { GlobalColors } from '../styles/global';

const translations = {
  en: {
    healthMonitor: 'Wellness Monitor',
    aiAnalysis: 'AI Analysis',
    currentVitals: 'Current Readings',
    deviceInformation: 'Device Information',
    medicalVitals: 'Activity Readings',
    activityData: 'Activity Data',
    deviceName: 'Device Name',
    status: 'Status',
    battery: 'Battery',
    deviceId: 'Device ID',
    heartRate: 'Activity Pulse',
    bloodPressure: 'Energy Balance',
    temperature: 'Body Warmth',
    oxygenLevel: 'Fresh Air Level',
    steps: 'Steps',
    fallRiskLevel: 'Fall Risk Level',
    rollCount: 'Roll Count',
    uploadInterval: 'Upload Interval',
    lastUpdated: 'Last Updated',
    fetchingVitals: 'Fetching readings...',
    analyzingWithAI: 'Analyzing with AI...',
    retry: 'Retry',
  },
  ar: {
    healthMonitor: 'مراقبة العافية',
    aiAnalysis: 'تحليل الذكاء الاصطناعي',
    currentVitals: 'القراءات الحالية',
    deviceInformation: 'معلومات الجهاز',
    medicalVitals: 'قراءات النشاط',
    activityData: 'بيانات النشاط',
    deviceName: 'اسم الجهاز',
    status: 'الحالة',
    battery: 'البطارية',
    deviceId: 'معرف الجهاز',
    heartRate: 'نبض النشاط',
    bloodPressure: 'توازن الطاقة',
    temperature: 'دفء الجسم',
    oxygenLevel: 'مستوى الهواء النقي',
    steps: 'الخطوات',
    fallRiskLevel: 'مستوى خطر السقوط',
    rollCount: 'عدد التقلبات',
    uploadInterval: 'فاصل التحميل',
    lastUpdated: 'آخر تحديث',
    fetchingVitals: 'جاري جلب القراءات...',
    analyzingWithAI: 'جاري التحليل بالذكاء الاصطناعي...',
    retry: 'إعادة المحاولة',
  },
};

const t = (language, key) => {
  return translations[language]?.[key] || translations.en[key] || key;
};

const SmallVitalsModal = ({ isVisible, onClose, isDarkMode, onSendAnalysisToChat, language = 'en' }) => {
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState('');
  const [vitalsData, setVitalsData] = useState(null);
  const [aiAnalysis, setAiAnalysis] = useState('');
  const [emotion, setEmotion] = useState('');
  const [wellness, setWellness] = useState('');
  const [error, setError] = useState('');
  const [analysisSent, setAnalysisSent] = useState(false);

  // Mock AI response generator
  const generateMockAIResponse = (vitals) => {
    const heartRate = parseInt(vitals.heartRate) || 70;
    const bloodPressure = vitals.bloodPressure || '120/80';
    const temperature = parseFloat(vitals.temperature) || 36.8;
    const oxygen = parseInt(vitals.oxygenSaturation) || 98;

    let mood = language === 'ar' ? 'هادئ' : 'Calm';
    let needsAttention = language === 'ar' ? 'لا' : 'No';

    if (heartRate > 100) {
      mood = language === 'ar' ? 'قلق' : 'Anxious';
      needsAttention = language === 'ar' ? 'نعم' : 'Yes';
    } else if (heartRate > 80) {
      mood = language === 'ar' ? 'متوتر' : 'Stressed';
    } else if (heartRate < 60) {
      mood = language === 'ar' ? 'مسترخي' : 'Relaxed';
    }

    if (temperature > 37.5) {
      mood = language === 'ar' ? 'دافئ' : 'Warm';
      needsAttention = language === 'ar' ? 'نعم' : 'Yes';
    } else if (temperature < 36.0) {
      mood = language === 'ar' ? 'بارد' : 'Cold';
    }

    if (oxygen < 95) {
      mood = language === 'ar' ? 'متعب' : 'Fatigued';
      needsAttention = language === 'ar' ? 'نعم' : 'Yes';
    }

    return { emotion: mood, wellness: needsAttention };
  };

  // Parse AI analysis
  const parseAIAnalysis = (text) => {
    if (!text) return { emotion: '', wellness: '' };
    const emotionMatch = text.match(/Emotion:?\s*([^\n]+)/i) || text.match(/الحالة العاطفية:?\s*([^\n]+)/);
    const wellnessMatch = text.match(/Wellness Status:?\s*([^\n]+)/i) || text.match(/الحالة الصحية:?\s*([^\n]+)/);
    if (emotionMatch && wellnessMatch) {
      return { emotion: emotionMatch[1].trim(), wellness: wellnessMatch[1].trim() };
    }
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    return { emotion: lines[0] || '', wellness: lines[1] || '' };
  };

  // Fetch and analyze vitals
  const startVitalsProcess = async () => {
    setLoading(true);
    setError('');
    setVitalsData(null);
    setAiAnalysis('');
    setEmotion('');
    setWellness('');
    setAnalysisSent(false);
    
    try {
      setStage(t(language, 'fetchingVitals'));
      
      // Get device ID
      const deviceId = await Storage.getDeviceId();
      if (!deviceId) {
        throw new Error(language === 'ar' ? 'لا يوجد جهاز متصل' : 'No device connected');
      }

      // Use getMedicalDataByDevice (same as HealthTab/Wellness tab) to get latest vitals
      let vitals = null;
      try {
        const deviceIdString = String(deviceId);
        const response = await getMedicalDataByDevice(deviceIdString);
        
        if (response?.status_code === 200 && response?.data) {
          const healthData = response.data;
          
          // Extract vitals using the same structure as HealthTab
          const hr = parseInt(healthData?.heart?.heart_rate) || 0;
          const bp = healthData?.blood;
          const temp = parseFloat(healthData?.temperature?.temperature) || 0;
          const oxygen = parseFloat(healthData?.oxygen?.oxygen_level) || 0;
          
          // Format blood pressure
          let bloodPressure = '120/80'; // default
          if (bp && bp.systolic && bp.diastolic) {
            bloodPressure = `${bp.systolic}/${bp.diastolic}`;
          } else if (bp?.value) {
            bloodPressure = bp.value;
          }
          
          vitals = {
            heartRate: hr || 70,
            bloodPressure: bloodPressure,
            temperature: temp || 36.8,
            oxygenSaturation: oxygen || 98,
            timestamp: healthData?.heart?.created_at || 
                     healthData?.blood?.created_at || 
                     healthData?.temperature?.created_at || 
                     healthData?.oxygen?.created_at || 
                     new Date().toISOString(),
          };
        }
      } catch (deviceError) {
        console.log('getMedicalDataByDevice failed, trying getMedicalVitals:', deviceError);
      }

      // Fallback 1: Try getMedicalVitals if getMedicalDataByDevice failed
      if (!vitals) {
        try {
          const vitalsResponse = await getMedicalVitals(deviceId);
          if (vitalsResponse?.data) {
            const latest = Array.isArray(vitalsResponse.data) 
              ? vitalsResponse.data[vitalsResponse.data.length - 1]
              : vitalsResponse.data;
            
            vitals = {
              heartRate: latest?.heartRate || latest?.heart_rate || 70,
              bloodPressure: latest?.bloodPressure || latest?.blood_pressure || '120/80',
              temperature: latest?.temperature || 36.8,
              oxygenSaturation: latest?.oxygenSaturation || latest?.oxygen_saturation || 98,
              timestamp: latest?.timestamp || new Date().toISOString(),
            };
          }
        } catch (vitalsError) {
          console.log('getMedicalVitals failed, trying getMedicalDataByCategory:', vitalsError);
        }
      }

      // Fallback 2: Use getMedicalDataByCategory if both above failed
      if (!vitals) {
        const end = new Date();
        const start = new Date();
        start.setDate(end.getDate() - 1);
        
        const formatDate = (d) => {
          const pad = (n) => String(n).padStart(2, '0');
          return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
        };

        const dateFrom = formatDate(start);
        const dateTo = formatDate(end);

        const [heartData, bloodData, tempData, oxygenData] = await Promise.all([
          getMedicalDataByCategory(deviceId, 'heart', dateFrom, dateTo).catch(() => ({ data: [] })),
          getMedicalDataByCategory(deviceId, 'blood', dateFrom, dateTo).catch(() => ({ data: [] })),
          getMedicalDataByCategory(deviceId, 'temperature', dateFrom, dateTo).catch(() => ({ data: [] })),
          getMedicalDataByCategory(deviceId, 'oxygen', dateFrom, dateTo).catch(() => ({ data: [] })),
        ]);

        // Extract data - handle multiple response structures
        const extractData = (response) => {
          if (!response) return [];
          if (response.status_code === 200 && response.data) {
            return Array.isArray(response.data) ? response.data : [];
          }
          if (response.data) {
            return Array.isArray(response.data) ? response.data : (response.data?.data || []);
          }
          if (Array.isArray(response)) {
            return response;
          }
          return [];
        };

        const heartValues = extractData(heartData);
        const bloodValues = extractData(bloodData);
        const tempValues = extractData(tempData);
        const oxygenValues = extractData(oxygenData);

        const latestHeart = heartValues.length > 0 ? heartValues[heartValues.length - 1] : null;
        const latestBlood = bloodValues.length > 0 ? bloodValues[bloodValues.length - 1] : null;
        const latestTemp = tempValues.length > 0 ? tempValues[tempValues.length - 1] : null;
        const latestOxygen = oxygenValues.length > 0 ? oxygenValues[oxygenValues.length - 1] : null;

        // Extract values from different possible field names
        const getHeartRate = (item) => {
          return item?.heart_rate || item?.heartRate || item?.value || 70;
        };
        
        const getBloodPressure = (item) => {
          if (item?.systolic && item?.diastolic) {
            return `${item.systolic}/${item.diastolic}`;
          }
          return item?.blood_pressure || item?.bloodPressure || item?.value || '120/80';
        };
        
        const getTemperature = (item) => {
          return parseFloat(item?.temperature || item?.value || 36.8);
        };
        
        const getOxygen = (item) => {
          return parseInt(item?.oxygen_level || item?.oxygenLevel || item?.oxygen_saturation || item?.oxygenSaturation || item?.value || 98);
        };

        vitals = {
          heartRate: getHeartRate(latestHeart),
          bloodPressure: getBloodPressure(latestBlood),
          temperature: getTemperature(latestTemp),
          oxygenSaturation: getOxygen(latestOxygen),
          timestamp: latestHeart?.created_at || 
                   latestBlood?.created_at || 
                   latestTemp?.created_at || 
                   latestOxygen?.created_at || 
                   new Date().toISOString(),
        };
      }

      setVitalsData(vitals);
      setStage(t(language, 'analyzingWithAI'));

      // Analyze with AI - Request only essential info (2 lines each)
      const vitalsPrompt = language === 'ar'
        ? `حلل العلامات الحيوية التالية وقدم تقييماً مختصراً:\n\nمعدل ضربات القلب: ${vitals.heartRate} BPM\nضغط الدم: ${vitals.bloodPressure} mmHg\nدرجة الحرارة: ${vitals.temperature}°C\nمستوى الأكسجين: ${vitals.oxygenSaturation}%\n\nأجب بجملتين فقط للحالة العاطفية وجملتين فقط للحالة الصحية. لا تضيف تفاصيل إضافية.`
        : `Analyze the following vitals and provide brief assessment:\n\nHeart Rate: ${vitals.heartRate} BPM\nBlood Pressure: ${vitals.bloodPressure} mmHg\nTemperature: ${vitals.temperature}°C\nOxygen Level: ${vitals.oxygenSaturation}%\n\nProvide only 2 lines for emotion and 2 lines for wellness status. No additional details.`;

      try {
        const response = await getMedicalDiagnosis(vitalsPrompt, [], language);
        const parsed = parseAIAnalysis(response);
        setAiAnalysis(response);
        // Extract only first 2 lines or essential info
        const emotionLines = parsed.emotion ? parsed.emotion.split('\n').slice(0, 2).join('\n').trim() : '';
        const wellnessLines = parsed.wellness ? parsed.wellness.split('\n').slice(0, 2).join('\n').trim() : '';
        setEmotion(emotionLines || '');
        setWellness(wellnessLines || '');
      } catch (aiError) {
        const mockResponse = generateMockAIResponse(vitals);
        setEmotion(mockResponse.emotion);
        setWellness(mockResponse.wellness);
      }
      
      setStage('Complete');
    } catch (error) {
      setError(error.message || (language === 'ar' ? 'حدث خطأ' : 'An error occurred'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isVisible) {
      startVitalsProcess();
    }
  }, [isVisible, language]);

  const renderContent = () => {
    if (error) {
      return (
        <View style={styles.errorContainer}>
          <MaterialIcons name="error" size={48} color="#FF6B6B" />
          <Text style={[styles.errorText, { color: isDarkMode ? '#FFFFFF' : '#1A202C' }]}>
            {error}
          </Text>
          <TouchableOpacity
            style={[styles.retryButton, { backgroundColor: GlobalColors.primary }]}
            onPress={startVitalsProcess}
          >
            <Text style={styles.retryButtonText}>{t(language, 'retry')}</Text>
          </TouchableOpacity>
        </View>
      );
    }
    
    if (loading) {
      return (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={GlobalColors.primary} />
          <Text style={[styles.loadingText, { color: isDarkMode ? '#FFFFFF' : '#1A202C' }]}>
            {stage}
          </Text>
        </View>
      );
    }
    
    return (
      <ScrollView 
        style={styles.contentContainer}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={true}
      >
        {(emotion || wellness) && (
          <View style={{ marginBottom: 20 }}>
            {/* Show Emotion and Wellness - Essential info only (2 lines each) */}
            {emotion && (
              <View style={[styles.analysisCard, { backgroundColor: isDarkMode ? '#2D3748' : '#E8F5E8' }]}>
                <Text style={[styles.analysisTitle, { color: isDarkMode ? '#FFFFFF' : '#1A202C' }]}>
                  {language === 'ar' ? 'الحالة العاطفية' : 'Emotion'}
                </Text>
                <View style={styles.analysisContent}>
                  <ScrollView 
                    style={styles.analysisScrollView}
                    nestedScrollEnabled={true}
                    showsVerticalScrollIndicator={true}
                  >
                    <Text style={[styles.analysisText, { color: isDarkMode ? '#E2E8F0' : '#4A5568' }]}>
                      {emotion}
                    </Text>
                  </ScrollView>
                </View>
              </View>
            )}
            {wellness && (
              <View style={[styles.analysisCard, { backgroundColor: isDarkMode ? '#2D3748' : '#E8F5E8' }]}>
                <Text style={[styles.analysisTitle, { color: isDarkMode ? '#FFFFFF' : '#1A202C' }]}>
                  {language === 'ar' ? 'حالة العافية' : 'Wellness Status'}
                </Text>
                <View style={styles.analysisContent}>
                  <ScrollView 
                    style={styles.analysisScrollView}
                    nestedScrollEnabled={true}
                    showsVerticalScrollIndicator={true}
                  >
                    <Text style={[styles.analysisText, { color: isDarkMode ? '#E2E8F0' : '#4A5568' }]}>
                      {wellness}
                    </Text>
                  </ScrollView>
                </View>
              </View>
            )}
            {onSendAnalysisToChat && !analysisSent && (
              <TouchableOpacity
                style={styles.sendToChatButton}
                onPress={() => {
                  onSendAnalysisToChat({ emotion, wellness, language });
                  setAnalysisSent(true);
                }}
              >
                <Text style={styles.sendToChatButtonText}>
                  {language === 'ar' ? 'إرسال التحليل إلى الدردشة' : 'Send Analysis to Chat'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        
        {vitalsData && (
          <View style={[styles.vitalsCard, { backgroundColor: isDarkMode ? '#2D3748' : '#F7FAFC' }]}>
            <Text style={[styles.vitalsTitle, { color: isDarkMode ? '#FFFFFF' : '#1A202C' }]}>
              {t(language, 'currentVitals')}
            </Text>
            <View style={styles.vitalsRow}>
              <View style={styles.vitalItem}>
                <Text style={[styles.vitalLabel, { color: isDarkMode ? '#A0AEC0' : '#718096' }]}>
                  {t(language, 'heartRate')}
                </Text>
                <Text style={[styles.vitalValue, { color: isDarkMode ? '#FFFFFF' : '#1A202C' }]}>
                  {vitalsData.heartRate} BPM
                </Text>
              </View>
              <View style={styles.vitalItem}>
                <Text style={[styles.vitalLabel, { color: isDarkMode ? '#A0AEC0' : '#718096' }]}>
                  {t(language, 'bloodPressure')}
                </Text>
                <Text style={[styles.vitalValue, { color: isDarkMode ? '#FFFFFF' : '#1A202C' }]}>
                  {vitalsData.bloodPressure} mmHg
                </Text>
              </View>
            </View>
            <View style={styles.vitalsRow}>
              <View style={styles.vitalItem}>
                <Text style={[styles.vitalLabel, { color: isDarkMode ? '#A0AEC0' : '#718096' }]}>
                  {t(language, 'temperature')}
                </Text>
                <Text style={[styles.vitalValue, { color: isDarkMode ? '#FFFFFF' : '#1A202C' }]}>
                  {vitalsData.temperature}°C
                </Text>
              </View>
              <View style={styles.vitalItem}>
                <Text style={[styles.vitalLabel, { color: isDarkMode ? '#A0AEC0' : '#718096' }]}>
                  {t(language, 'oxygenLevel')}
                </Text>
                <Text style={[styles.vitalValue, { color: isDarkMode ? '#FFFFFF' : '#1A202C' }]}>
                  {vitalsData.oxygenSaturation}%
                </Text>
              </View>
            </View>
          </View>
        )}
      </ScrollView>
    );
  };

  return (
    <Modal
      visible={isVisible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={[styles.modalContainer, { backgroundColor: isDarkMode ? '#1A202C' : '#FFFFFF' }]}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>{t(language, 'healthMonitor')}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <MaterialIcons name="close" size={24} color={isDarkMode ? '#FFFFFF' : '#1A202C'} />
            </TouchableOpacity>
          </View>
          {renderContent()}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    width: '85%',
    height: '70%',
    borderRadius: 20,
    padding: 0,
    elevation: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.1)',
    backgroundColor: GlobalColors.primary,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'Tajawal-Bold',
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentContainer: {
    flex: 1,
    padding: 20,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 20,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    fontFamily: 'Tajawal-Regular',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    marginTop: 16,
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 20,
    fontFamily: 'Tajawal-Regular',
  },
  retryButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    fontFamily: 'Tajawal-Bold',
  },
  analysisCard: {
    padding: 20,
    borderRadius: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: GlobalColors.primary,
  },
  analysisTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 12,
    textAlign: 'center',
    fontFamily: 'Tajawal-Bold',
  },
  analysisContent: {
    padding: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 12,
    borderLeftWidth: 3,
    borderLeftColor: GlobalColors.primary,
    maxHeight: 120, // Limit height to enable scrolling
  },
  analysisScrollView: {
    maxHeight: 120,
  },
  analysisText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
    textAlign: 'center',
    fontFamily: 'Tajawal-Medium',
  },
  vitalsCard: {
    padding: 20,
    borderRadius: 16,
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  vitalsTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 20,
    textAlign: 'center',
    fontFamily: 'Tajawal-Bold',
  },
  vitalsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  vitalItem: {
    flex: 1,
    marginHorizontal: 4,
    padding: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.8)',
    borderRadius: 8,
    alignItems: 'center',
  },
  vitalLabel: {
    fontSize: 12,
    marginBottom: 6,
    fontWeight: '500',
    textAlign: 'center',
    fontFamily: 'Tajawal-Medium',
  },
  vitalValue: {
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    fontFamily: 'Tajawal-Bold',
  },
  sendToChatButton: {
    marginTop: 16,
    backgroundColor: GlobalColors.primary,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  sendToChatButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
    fontFamily: 'Tajawal-Bold',
  },
});

export default SmallVitalsModal;

