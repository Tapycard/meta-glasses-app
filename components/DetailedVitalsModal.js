import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, ActivityIndicator, ScrollView, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { getMedicalDataByCategory } from '../services/api';
import { getMedicalDiagnosis } from '../utils/client-azure';
import Storage from '../utils/storage';
import { GlobalColors } from '../styles/global';
import { useLanguage } from '../context/LanguageContext';

const DetailedVitalsModal = ({ isVisible, onClose, language: languageProp = 'en' }) => {
  const { t, isRTL, currentLanguage } = useLanguage();
  const language = languageProp || currentLanguage;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [aiText, setAiText] = useState('');
  const [parsed, setParsed] = useState(null);
  const [range, setRange] = useState(null);
  const [dateRange, setDateRange] = useState('weekly'); // 'daily', 'weekly', 'monthly'

  useEffect(() => {
    if (isVisible) {
      setLoading(true);
      setError(null);
      setAiText('');
      runDetailedAnalysis();
    }
  }, [isVisible, dateRange]);

  const runDetailedAnalysis = async () => {
    try {
      // Check if user is logged in
      const accessToken = await Storage.getAccessToken();
      if (!accessToken) {
        throw new Error('Please login to view vitals analysis');
      }

      const deviceId = await Storage.getDeviceId();
      if (!deviceId) {
        throw new Error('No device connected. Please add a device first.');
      }

      // PATCH: Always fetch monthly (30 days) data, then filter client-side
      // This works around API issues with 1-day and 7-day queries
      const now = new Date();
      const monthlyEnd = new Date(now);
      const monthlyStart = new Date(now);
      monthlyStart.setUTCDate(now.getUTCDate() - 29); // Last 30 days (includes today = 30 days total)
      monthlyStart.setUTCHours(0, 0, 0, 0); // Start of day
      monthlyEnd.setUTCHours(23, 59, 59, 999); // End of day

      // Use same format as ChatbotScreen formatDateTimeForAPI (NO SECONDS)
      const formatDate = (d) => {
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      };

      // Always fetch monthly data for all three options
      const monthlyDateFrom = formatDate(monthlyStart);
      const monthlyDateTo = formatDate(monthlyEnd);

      // Calculate display range for UI display only (AI will filter the data)
      const displayEnd = new Date(now);
      const displayStart = new Date(now);
      
      if (dateRange === 'daily') {
        // Today only
        displayStart.setUTCDate(displayEnd.getUTCDate() - 0);
        displayStart.setUTCHours(0, 0, 0, 0);
        displayEnd.setUTCHours(23, 59, 59, 999);
      } else if (dateRange === 'weekly') {
        // Last 7 days (includes today = 7 days total)
        displayStart.setUTCDate(displayEnd.getUTCDate() - 6);
        displayStart.setUTCHours(0, 0, 0, 0);
        displayEnd.setUTCHours(23, 59, 59, 999);
      } else {
        // Monthly - use same as monthly fetch
        displayStart.setUTCDate(displayEnd.getUTCDate() - 29);
        displayStart.setUTCHours(0, 0, 0, 0);
        displayEnd.setUTCHours(23, 59, 59, 999);
      }

      const dateFrom = formatDate(displayStart);
      const dateTo = formatDate(displayEnd);
      setRange({ from: dateFrom, to: dateTo });

      // Debug logging
      if (__DEV__) {
        console.log(`DetailedVitalsModal: Fetching monthly data, AI will filter for ${dateRange}:`, {
          dateRange,
          monthlyRange: { from: monthlyDateFrom, to: monthlyDateTo },
          requestedRange: { from: dateFrom, to: dateTo },
        });
      }

      // Always fetch monthly data (30 days) - this works reliably
      const [heartData, bloodData, tempData, oxygenData] = await Promise.all([
        getMedicalDataByCategory(deviceId, 'heart', monthlyDateFrom, monthlyDateTo).catch((err) => {
          console.log('Heart data fetch failed:', err?.message || err);
          return { data: [] };
        }),
        getMedicalDataByCategory(deviceId, 'blood', monthlyDateFrom, monthlyDateTo).catch((err) => {
          console.log('Blood data fetch failed:', err?.message || err);
          return { data: [] };
        }),
        getMedicalDataByCategory(deviceId, 'temperature', monthlyDateFrom, monthlyDateTo).catch((err) => {
          console.log('Temperature data fetch failed:', err?.message || err);
          return { data: [] };
        }),
        getMedicalDataByCategory(deviceId, 'oxygen', monthlyDateFrom, monthlyDateTo).catch((err) => {
          console.log('Oxygen data fetch failed:', err?.message || err);
          return { data: [] };
        }),
      ]);

      // Extract data from API responses
      const extractData = (response, category) => {
        if (!response) return [];
        
        // Check if response has status_code 200 and data
        if (response.status_code === 200 && response.data) {
          return Array.isArray(response.data) ? response.data : [];
        }
        // Check if response has data property
        if (response.data) {
          return Array.isArray(response.data) ? response.data : (response.data?.data || []);
        }
        // Check if response is directly an array
        if (Array.isArray(response)) {
          return response;
        }
        
        return [];
      };

      // Extract all monthly data - no client-side filtering, AI will filter based on prompt
      const monthlyHeart = extractData(heartData, 'heart');
      const monthlyBlood = extractData(bloodData, 'blood');
      const monthlyTemp = extractData(tempData, 'temperature');
      const monthlyOxygen = extractData(oxygenData, 'oxygen');

      if (__DEV__) {
        console.log(`Monthly data fetched (AI will filter for ${dateRange}):`, {
          heart: monthlyHeart.length,
          blood: monthlyBlood.length,
          temperature: monthlyTemp.length,
          oxygen: monthlyOxygen.length,
        });
      }

      // Send all monthly data to AI - it will filter based on the prompt instructions
      const datasets = {
        dateFrom,
        dateTo,
        results: {
          heart: monthlyHeart,
          blood: monthlyBlood,
          temperature: monthlyTemp,
          oxygen: monthlyOxygen,
        },
      };

      // Check if we have any data
      const hasData = Object.values(datasets.results).some(arr => Array.isArray(arr) && arr.length > 0);
      if (!hasData) {
        // Get period text based on selected date range
        const periodText = dateRange === 'daily' 
          ? (language === 'ar' ? 'اليوم' : 'today')
          : dateRange === 'weekly'
          ? (language === 'ar' ? 'آخر 7 أيام' : 'the last 7 days')
          : (language === 'ar' ? 'آخر 30 يوماً' : 'the last 30 days');
        
        const errorMessage = language === 'ar'
          ? `لا توجد بيانات حيوية متاحة لـ ${periodText}. يرجى التأكد من أن جهازك متصل ومتزامن مع البيانات.`
          : `No vitals data available for ${periodText}. Please ensure your device is connected and syncing data.`;
        
        throw new Error(errorMessage);
      }

      // Function to validate response meets format requirements
      const validateResponse = (normalized) => {
        // For Arabic, use character count (more accurate than word count)
        // For English, use word count
        const isArabic = language === 'ar';
        
        // Check mood - should be single sentence (15-30 words / 50-100 chars Arabic)
        const moodText = normalized.mood || '';
        const moodWords = moodText.split(/\s+/).length;
        const moodChars = moodText.length;
        const moodSentences = moodText.split(/[.!?]\s+/).filter(s => s.trim().length > 5).length;
        
        // Mood should be 1 sentence, 15-30 words (English) or 50-100 chars (Arabic)
        const moodValid = isArabic 
          ? (moodChars >= 50 && moodChars <= 150 && moodSentences <= 2) // Allow slight flexibility
          : (moodWords >= 10 && moodWords <= 40 && moodSentences <= 2);
        
        // Check summary - should be one paragraph (4-6 sentences, 80-120 words / 200-400 chars Arabic)
        const summaryText = normalized.summary || '';
        const summaryWords = summaryText.split(/\s+/).length;
        const summaryChars = summaryText.length;
        const summarySentences = summaryText.split(/[.!?]\s+/).filter(s => s.trim().length > 10).length;
        
        // Summary should be 4-6 sentences, 80-120 words (English) or 200-400 chars (Arabic)
        const summaryValid = isArabic
          ? (summaryChars >= 180 && summaryChars <= 500 && summarySentences >= 3 && summarySentences <= 8)
          : (summaryWords >= 70 && summaryWords <= 150 && summarySentences >= 3 && summarySentences <= 8);
        
        // Check risks count - should be exactly 3
        const risksCount = normalized.risks ? normalized.risks.length : 0;
        const risksValid = risksCount === 3;
        
        const isValid = moodValid && summaryValid && risksValid;
        
        return {
          isValid,
          issues: !isValid ? {
            mood: !moodValid ? `Mood format invalid: ${moodWords} words, ${moodSentences} sentences (should be 1 sentence, 15-30 words)` : null,
            summary: !summaryValid ? `Summary format invalid: ${summaryWords} words, ${summarySentences} sentences (should be 4-6 sentences, 80-120 words)` : null,
            risks: !risksValid ? `Risks count invalid: ${risksCount} (should be exactly 3)` : null,
          } : null
        };
      };

      // Try up to 2 times (original + 1 retry)
      let response = null;
      let parsed = null;
      let normalized = null;
      let attempts = 0;
      const maxAttempts = 2;

      while (attempts < maxAttempts) {
        const prompt = buildAnalysisPrompt(datasets, language, dateRange, attempts > 0);
        response = await getMedicalDiagnosis(prompt, [], language);

        try {
          // Try to extract JSON from response (might have extra text)
          let jsonStr = response.trim();
          
          // Remove markdown code blocks if present
          jsonStr = jsonStr.replace(/```json\s*/g, '').replace(/```\s*/g, '');
          
          // Try to find JSON object in the response
          const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            jsonStr = jsonMatch[0];
          }
          
          parsed = JSON.parse(jsonStr);
          normalized = normalizeResult(parsed);
          
          // Validate that we have meaningful content
          if (!normalized.mood && !normalized.summary && normalized.risks.length === 0) {
            throw new Error('Invalid response format - no content');
          }
          
          // Validate minimum requirements
          const validation = validateResponse(normalized);
          if (validation.isValid || attempts === maxAttempts - 1) {
            // Valid response or last attempt - use it
            setParsed(normalized);
            setAiText('');
            break;
          } else {
            // Response doesn't meet requirements, retry
            console.log('Response validation failed, retrying:', validation.issues);
            attempts++;
            continue;
          }
        } catch (parseError) {
          console.log('Failed to parse JSON response:', parseError);
          if (attempts === maxAttempts - 1) {
            // Last attempt failed, show raw text
            setAiText(response);
            break;
          }
          attempts++;
          continue;
        }
      }
    } catch (e) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  };

  const buildAnalysisPrompt = (datasets, language = 'en', dateRange = 'weekly', isRetry = false) => {
    const { dateFrom, dateTo, results } = datasets;
    const stringify = (obj) => {
      try {
        return JSON.stringify(obj).slice(0, 5000);
      } catch {
        return String(obj);
      }
    };

    // Get period text based on date range
    const periodText = dateRange === 'daily' 
      ? (language === 'ar' ? 'اليوم' : 'today')
      : dateRange === 'weekly'
      ? (language === 'ar' ? 'آخر 7 أيام' : 'the last 7 days')
      : (language === 'ar' ? 'آخر 30 يوماً' : 'the last 30 days');

    // CRITICAL: Same detail level required regardless of date range
    const detailEmphasis = isRetry 
      ? (language === 'ar' 
          ? `⚠️ مهم جداً: التحليل السابق كان قصيراً جداً. يجب أن يكون التحليل مفصلًا وشاملاً بنفس المستوى بغض النظر عن الفترة الزمنية (يوم واحد، 7 أيام، أو 30 يوماً).\n\n`
          : `⚠️ CRITICAL: The previous analysis was too short. The analysis MUST be detailed and comprehensive at the same level regardless of time period (1 day, 7 days, or 30 days).\n\n`)
      : (language === 'ar'
          ? `⚠️ مهم جداً: يجب أن يكون مستوى التفصيل والشمولية متساوياً تماماً بغض النظر عن الفترة الزمنية (يوم واحد، 7 أيام، أو 30 يوماً). حتى لو كانت الفترة يوم واحد فقط، يجب أن يكون التحليل شاملاً ومفصلاً بنفس المستوى.\n\n`
          : `⚠️ CRITICAL: The level of detail and comprehensiveness MUST be exactly the same regardless of time period (1 day, 7 days, or 30 days). Even if the period is only 1 day, the analysis must be comprehensive and detailed at the same level.\n\n`);

    if (language === 'ar') {
      return (
        `أنت مساعد ذكي لنمط الحياة والعافية العامة، ولست طبيباً. مهمتك تلخيص بيانات النشاط بلغة بسيطة بنفس التنسيق والتفصيل لكل فترة زمنية. لا تشخّص ولا تذكر أمراضاً ولا تقدّم نصائح علاجية أو دوائية.\n\n` +
        `ملاحظة: هذا ملخص عام لأغراض المعلومات فقط.\n\n` +
        `الفترة الزمنية: ${periodText} (من ${dateFrom} إلى ${dateTo})\n\n` +
        detailEmphasis +
        `مهم جداً: البيانات المقدمة أدناه تحتوي على بيانات لآخر 30 يوماً. يجب عليك تصفية البيانات واستخدام فقط البيانات التي تقع في الفترة من ${dateFrom} إلى ${dateTo}.\n` +
        `كل عنصر بيانات يحتوي على حقل "created_at" الذي يحتوي على التاريخ والوقت. استخدم فقط العناصر التي تقع ضمن النطاق الزمني المحدد.\n\n` +
        `بيانات النشاط:\n` +
        `- بيانات القلب (آخر 30 يوماً - قم بالتصفية حسب التاريخ):\n${stringify(results.heart)}\n\n` +
        `- بيانات ضغط الدم (آخر 30 يوماً - قم بالتصفية حسب التاريخ):\n${stringify(results.blood)}\n\n` +
        `- بيانات درجة الحرارة (آخر 30 يوماً - قم بالتصفية حسب التاريخ):\n${stringify(results.temperature)}\n\n` +
        `- بيانات مستوى الأكسجين (آخر 30 يوماً - قم بالتصفية حسب التاريخ):\n${stringify(results.oxygen)}\n\n` +
        `المطلوب:\n` +
        `لخّص بيانات النشاط للفترة من ${dateFrom} إلى ${dateTo} فقط باللغة العربية فقط.\n\n` +
        `يجب أن يكون الرد بصيغة JSON صالحة فقط بدون أي نص إضافي. استخدم البنية التالية بدقة:\n` +
        `{\n` +
        `  "risks": ["خطر 1", "خطر 2", "خطر 3"],\n` +
        `  "mood": "جملة واحدة مختصرة وواضحة",\n` +
        `  "diseases": [],\n` +
        `  "summary": "فقرة شاملة واحدة"\n` +
        `}\n\n` +
        `متطلبات التنسيق الصارمة (يجب الالتزام بها بدقة - نفس التنسيق لكل فترة زمنية):\n\n` +
        `1. "risks": يجب أن يحتوي على 3 نقاط للمتابعة بالضبط (ملاحظات عامة عن الاتجاهات، دون تشخيص). كل خطر يجب أن يكون جملة واحدة كاملة وواضحة ومهنية (20-40 كلمة لكل خطر). أمثلة:\n` +
        `   - "كان نبض النشاط أعلى من المعتاد في فترات بعد الظهر (حوالي 103)"\n` +
        `   - "بقيت قراءات توازن الطاقة ضمن النطاق المعتاد مع تغيرات يومية بسيطة"\n` +
        `   - "كان مستوى الهواء النقي مستقراً غالباً مع بعض القراءات الأقل مساءً"\n\n` +
        `2. "mood": يجب أن يكون جملة واحدة مختصرة وواضحة ومهنية (15-30 كلمة). مثال: "يبدو اليوم أكثر انشغالاً من المعتاد مع نبض نشاط أعلى بعد الظهر". لا تكتب فقرة أو عدة جمل.\n\n` +
        `3. "diseases": يجب أن تكون دائماً مصفوفة فارغة []. لا تذكر أي أمراض أو حالات.\n\n` +
        `4. "summary": يجب أن يكون فقرة واحدة شاملة ومهنية (4-6 جمل، 80-120 كلمة). يجب أن يتضمن:\n` +
        `   - ملخص للاتجاهات العامة في البيانات (معدل ضربات القلب، ضغط الدم، درجة الحرارة، مستوى الأكسجين)\n` +
        `   - لمحة عامة عن مستوى النشاط والراحة\n` +
        `   - ملاحظات حول القراءات الخارجة عن النطاق المعتاد\n` +
        `   - نصائح عامة لنمط الحياة، مع اقتراح مختص مؤهل لأي استفسار\n\n` +
        `5. جميع النصوص يجب أن تكون باللغة العربية فقط. لا تستخدم أي كلمات إنجليزية.\n` +
        `6. يجب أن يكون التحليل احترافياً ومهنياً. نفس المستوى من التفصيل لكل فترة زمنية (يوم واحد، 7 أيام، 30 يوماً).\n` +
        `7. لا تقلل من التفاصيل بسبب قصر الفترة الزمنية. التنسيق والتفصيل يجب أن يكون متساوياً دائماً.\n\n` +
        `أعد JSON صالح فقط بدون أي نص إضافي قبل أو بعد JSON.`
      );
    }

    return (
      `You are a general lifestyle and wellness assistant, not a doctor. Summarize the activity data in plain language with the same format and detail level for every time period. Never diagnose, name diseases, or give treatment or medicine advice.\n\n` +
      `Note: this is a general summary for information only.\n\n` +
      `Time Period: ${periodText} (from ${dateFrom} to ${dateTo})\n\n` +
      detailEmphasis +
      `CRITICAL: The data provided below contains the last 30 days of data. You MUST filter the data and use ONLY data points that fall within the date range from ${dateFrom} to ${dateTo}.\n` +
      `Each data item contains a "created_at" field with the date and time. Only use items that fall within the specified time range.\n\n` +
      `Activity Data:\n` +
      `- Heart Rate Data (last 30 days - filter by date):\n${stringify(results.heart)}\n\n` +
      `- Blood Pressure Data (last 30 days - filter by date):\n${stringify(results.blood)}\n\n` +
      `- Temperature Data (last 30 days - filter by date):\n${stringify(results.temperature)}\n\n` +
      `- Oxygen Level Data (last 30 days - filter by date):\n${stringify(results.oxygen)}\n\n` +
      `Required:\n` +
      `Summarize the activity data for the period from ${dateFrom} to ${dateTo} only, in English only.\n\n` +
      `The response must be valid JSON only with no additional text. Use the following structure exactly:\n` +
      `{\n` +
      `  "risks": ["Risk 1", "Risk 2", "Risk 3"],\n` +
      `  "mood": "Single concise sentence",\n` +
      `  "diseases": [],\n` +
      `  "summary": "One comprehensive paragraph"\n` +
      `}\n\n` +
      `STRICT FORMAT REQUIREMENTS (must be followed precisely - same format for every time period):\n\n` +
      `1. "risks": Must contain exactly 3 points to watch (general observations about trends, no diagnosis). Each risk must be a single complete, clear, and professional sentence (20-40 words per risk). Examples:\n` +
      `   - "Activity pulse was higher than usual in the afternoons (around 103 bpm)"\n` +
      `   - "Energy balance readings stayed in the usual range with small day-to-day changes"\n` +
      `   - "Fresh air level was usually steady, with a few lower readings in the evenings"\n\n` +
      `2. "mood": Must be a single concise, clear, and professional sentence (15-30 words). Example: "Seems a bit busier than usual, with higher activity pulse in the afternoons". Do NOT write a paragraph or multiple sentences.\n\n` +
      `3. "diseases": Must always be an empty array []. Never mention diseases or conditions.\n\n` +
      `4. "summary": Must be one comprehensive professional paragraph (4-6 sentences, 80-120 words). Must include:\n` +
      `   - Summary of general trends in the data (heart rate, blood pressure, temperature, oxygen level)\n` +
      `   - A general view of activity and rest levels\n` +
      `   - Notes on readings outside the usual range\n` +
      `   - General lifestyle tips, and a suggestion to see a qualified professional for any concern\n\n` +
      `5. All text must be in English only. Do not use any Arabic words.\n` +
      `6. The analysis must be professional and consistent. Same level of detail for every time period (1 day, 7 days, 30 days).\n` +
      `7. Do not reduce details due to short time period. The format and detail level must always be equal.\n\n` +
      `Return valid JSON only with no additional text before or after the JSON.`
    );
  };

  const splitToArray = (val) => {
    if (!val) return [];
    if (Array.isArray(val)) return val.filter(Boolean);
    const text = String(val);
    return text
      .replace(/\r/g, '')
      .split(/\n|;|,|\u2022|\-|\*/)
      .map((s) => s.trim())
      .filter(Boolean);
  };

  const normalizeResult = (obj) => {
    const labels = {
      risks: language === 'ar' ? 'نقاط للمتابعة' : 'Points to watch',
      diseases: language === 'ar' ? 'ملاحظات' : 'Notes',
      mood: language === 'ar' ? 'المزاج/الرفاه' : 'Mood',
      summary: language === 'ar' ? 'الخلاصة' : 'Summary',
    };
    const risks = splitToArray(
      obj.risks || obj.health_risks || obj.risk || obj[labels.risks] || obj?.analysis?.risks
    );
    const diseases = splitToArray(
      obj.diseases ||
        obj.underlying_diseases ||
        obj.conditions ||
        obj[labels.diseases] ||
        obj?.analysis?.diseases
    );
    const mood = obj.mood || obj.emotion || obj[labels.mood] || obj?.analysis?.mood || '';
    const summary = obj.summary || obj.overview || obj[labels.summary] || obj?.analysis?.summary || '';
    return { risks, diseases, mood, summary };
  };

  const getTitle = () => {
    const periodText = dateRange === 'daily' 
      ? t('vitalsModal.today')
      : dateRange === 'weekly'
      ? t('vitalsModal.7Days')
      : t('vitalsModal.30Days');
    return `${t('vitalsModal.detailedMedicalAnalysis')} (${periodText})`;
  };
  const labels = {
    risks: t('vitalsModal.healthRisks'),
    mood: t('vitalsModal.mood'),
    diseases: t('vitalsModal.underlyingDiseases'),
    summary: t('vitalsModal.summary'),
  };

  // English Modal Components (LTR)
  const ChipEN = ({ color = GlobalColors.primary, bg = 'rgba(28,35,47,0.1)', icon = 'verified', text }) => (
    <View style={[styles.chipEN, { backgroundColor: bg, borderColor: color }]}>
      <MaterialIcons name={icon} size={16} color={color} />
      <Text style={[styles.chipTextEN, { color }]}>{text}</Text>
    </View>
  );

  const SectionEN = ({ titleText, icon, children }) => (
    <View style={styles.sectionEN}>
      <View style={styles.sectionHeaderEN}>
        <MaterialIcons name={icon} size={20} color={GlobalColors.primary} />
        <Text style={styles.sectionTitleEN}>{titleText}</Text>
      </View>
      {children}
    </View>
  );

  // Arabic Modal Components (RTL)
  const ChipAR = ({ color = GlobalColors.primary, bg = 'rgba(28,35,47,0.1)', icon = 'verified', text }) => (
    <View style={[styles.chipAR, { backgroundColor: bg, borderColor: color }]}>
      <Text style={[styles.chipTextAR, { color }]}>{text}</Text>
      <MaterialIcons name={icon} size={16} color={color} />
    </View>
  );

  const SectionAR = ({ titleText, icon, children }) => (
    <View style={styles.sectionAR}>
      <View style={styles.sectionHeaderAR}>
        <Text style={styles.sectionTitleAR}>{titleText}</Text>
        <MaterialIcons name={icon} size={20} color={GlobalColors.primary} />
      </View>
      <View style={styles.sectionContentAR}>
        {children}
      </View>
    </View>
  );

  // Render English Modal (LTR)
  const renderEnglishModal = () => (
    <Modal visible={isVisible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContentEN}>
          <View style={styles.modalHeaderEN}>
            <Text style={styles.modalTitleEN}>{getTitle()}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <MaterialIcons name="close" size={24} color={GlobalColors.darkGrey} />
            </TouchableOpacity>
          </View>

          <View style={styles.dateRangeSelectorEN}>
            <TouchableOpacity
              style={[styles.dateRangeButton, dateRange === 'daily' && styles.dateRangeButtonActive]}
              onPress={() => setDateRange('daily')}
            >
              <Text style={[styles.dateRangeButtonText, dateRange === 'daily' && styles.dateRangeButtonTextActive]}>
                {t('vitalsModal.daily')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.dateRangeButton, dateRange === 'weekly' && styles.dateRangeButtonActive]}
              onPress={() => setDateRange('weekly')}
            >
              <Text style={[styles.dateRangeButtonText, dateRange === 'weekly' && styles.dateRangeButtonTextActive]}>
                {t('vitalsModal.weekly')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.dateRangeButton, dateRange === 'monthly' && styles.dateRangeButtonActive]}
              onPress={() => setDateRange('monthly')}
            >
              <Text style={[styles.dateRangeButtonText, dateRange === 'monthly' && styles.dateRangeButtonTextActive]}>
                {t('vitalsModal.monthly')}
              </Text>
            </TouchableOpacity>
          </View>

          {loading && (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={GlobalColors.primary} />
              <Text style={styles.loadingTextEN}>
                {dateRange === 'daily'
                  ? t('vitalsModal.fetchingToday')
                  : dateRange === 'weekly'
                  ? t('vitalsModal.fetching7Days')
                  : t('vitalsModal.fetching30Days')}
              </Text>
            </View>
          )}

          {!loading && error && (
            <View style={styles.errorContainerEN}>
              <Text style={styles.errorTextEN}>{error}</Text>
              <TouchableOpacity style={styles.retryButtonEN} onPress={runDetailedAnalysis}>
                <Text style={styles.retryText}>{t('vitalsModal.retry')}</Text>
              </TouchableOpacity>
            </View>
          )}

          {!loading && !error && parsed && (
            <ScrollView style={styles.scrollViewEN} contentContainerStyle={styles.scrollContentEN}>
              {range && (
                <Text style={styles.rangeTextEN}>
                  {t('vitalsModal.range')} {range.from} → {range.to}
                </Text>
              )}
              <View style={styles.disclaimerContainerEN}>
                <MaterialIcons name="info" size={18} color={GlobalColors.warning} />
                <Text style={styles.disclaimerTextEN}>
                  {t('vitalsModal.warning')}
                </Text>
              </View>
              {parsed.mood && (
                <SectionEN titleText={labels.mood} icon="emoji-emotions">
                  <View style={styles.chipContainerEN}>
                    <ChipEN text={parsed.mood} icon="emoji-emotions" color={GlobalColors.primary} bg="rgba(28,35,47,0.1)" />
                  </View>
                </SectionEN>
              )}
              {Array.isArray(parsed.risks) && parsed.risks.length > 0 && (
                <SectionEN titleText={labels.risks} icon="health-and-safety">
                  {parsed.risks.map((r, i) => (
                    <View key={`risk-${i}`} style={styles.listItemEN}>
                      <MaterialIcons name="warning-amber" size={18} color={GlobalColors.warning} />
                      <Text style={styles.listTextEN}>{r}</Text>
                    </View>
                  ))}
                </SectionEN>
              )}
              {false && (
                <SectionEN titleText={labels.diseases} icon="coronavirus">
                  {parsed.diseases.map((d, i) => (
                    <View key={`dis-${i}`} style={styles.listItemEN}>
                      <MaterialIcons name="science" size={18} color={GlobalColors.error} />
                      <Text style={styles.listTextEN}>{d}</Text>
                    </View>
                  ))}
                </SectionEN>
              )}
              {parsed.summary && (
                <SectionEN titleText={labels.summary} icon="summarize">
                  <View style={styles.summaryBoxEN}>
                    <Text style={styles.summaryTextEN}>{parsed.summary}</Text>
                  </View>
                </SectionEN>
              )}
            </ScrollView>
          )}

          {!loading && !error && !parsed && aiText && (
            <ScrollView style={styles.scrollViewEN} contentContainerStyle={styles.scrollContentEN}>
              {range && (
                <Text style={styles.rangeTextEN}>
                  {t('vitalsModal.range')} {range.from} → {range.to}
                </Text>
              )}
              <View style={styles.disclaimerContainerEN}>
                <MaterialIcons name="info" size={18} color={GlobalColors.warning} />
                <Text style={styles.disclaimerTextEN}>
                  {t('vitalsModal.warning')}
                </Text>
              </View>
              <View style={styles.summaryBoxEN}>
                <Text style={styles.rawTextEN}>{aiText}</Text>
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );

  // Render Arabic Modal (RTL)
  const renderArabicModal = () => (
    <Modal visible={isVisible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContentAR}>
          <View style={styles.modalHeaderAR}>
            <TouchableOpacity onPress={onClose} style={styles.closeButtonAR}>
              <MaterialIcons name="close" size={24} color={GlobalColors.darkGrey} />
            </TouchableOpacity>
            <Text style={styles.modalTitleAR}>{getTitle()}</Text>
          </View>

          <View style={styles.dateRangeSelectorAR}>
            <TouchableOpacity
              style={[styles.dateRangeButton, dateRange === 'daily' && styles.dateRangeButtonActive]}
              onPress={() => setDateRange('daily')}
            >
              <Text style={[styles.dateRangeButtonText, dateRange === 'daily' && styles.dateRangeButtonTextActive]}>
                {t('vitalsModal.daily')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.dateRangeButton, dateRange === 'weekly' && styles.dateRangeButtonActive]}
              onPress={() => setDateRange('weekly')}
            >
              <Text style={[styles.dateRangeButtonText, dateRange === 'weekly' && styles.dateRangeButtonTextActive]}>
                {t('vitalsModal.weekly')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.dateRangeButton, dateRange === 'monthly' && styles.dateRangeButtonActive]}
              onPress={() => setDateRange('monthly')}
            >
              <Text style={[styles.dateRangeButtonText, dateRange === 'monthly' && styles.dateRangeButtonTextActive]}>
                {t('vitalsModal.monthly')}
              </Text>
            </TouchableOpacity>
          </View>

          {loading && (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={GlobalColors.primary} />
              <Text style={styles.loadingTextAR}>
                {dateRange === 'daily' 
                  ? t('vitalsModal.fetchingToday')
                  : dateRange === 'weekly'
                  ? t('vitalsModal.fetching7Days')
                  : t('vitalsModal.fetching30Days')}
              </Text>
            </View>
          )}

          {!loading && error && (
            <View style={styles.errorContainerAR}>
              <Text style={styles.errorTextAR}>{error}</Text>
              <TouchableOpacity style={styles.retryButtonAR} onPress={runDetailedAnalysis}>
                <Text style={styles.retryText}>{t('vitalsModal.retry')}</Text>
              </TouchableOpacity>
            </View>
          )}

          {!loading && !error && parsed && (
            <ScrollView style={styles.scrollViewAR} contentContainerStyle={styles.scrollContentAR}>
              {range && (
                <Text style={styles.rangeTextAR}>
                  {t('vitalsModal.range')} {range.from} → {range.to}
                </Text>
              )}
              <View style={styles.disclaimerContainerAR}>
                <MaterialIcons name="info" size={18} color={GlobalColors.warning} />
                <Text style={styles.disclaimerTextAR}>
                  {t('vitalsModal.warning')}
                </Text>
              </View>
              {parsed.mood && (() => {
                // Extract emoji from text and separate it
                const emojiRegex = /[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]|[\u{1F600}-\u{1F64F}]|[\u{1F680}-\u{1F6FF}]/u;
                const emojiMatch = parsed.mood.match(emojiRegex);
                const emoji = emojiMatch ? emojiMatch[0] : null;
                const textWithoutEmoji = emoji ? parsed.mood.replace(emojiRegex, '').trim() : parsed.mood;
                
                return (
                  <SectionAR titleText={labels.mood} icon="emoji-emotions">
                    <View style={styles.chipContainerAR}>
                      <View style={[styles.chipAR, { backgroundColor: 'rgba(28,35,47,0.1)', borderColor: GlobalColors.primary }]}>
                        {emoji && <Text style={styles.chipEmojiAR}>{emoji}</Text>}
                        <MaterialIcons name="emoji-emotions" size={16} color={GlobalColors.primary} />
                        <Text style={[styles.chipTextAR, { color: GlobalColors.primary }]}>{textWithoutEmoji}</Text>
                      </View>
                    </View>
                  </SectionAR>
                );
              })()}
              {Array.isArray(parsed.risks) && parsed.risks.length > 0 && (
                <SectionAR titleText={labels.risks} icon="health-and-safety">
                  {parsed.risks.map((r, i) => (
                    <View key={`risk-${i}`} style={styles.listItemAR}>
                      <MaterialIcons name="warning-amber" size={18} color={GlobalColors.warning} />
                      <Text style={styles.listTextAR}>{r}</Text>
                    </View>
                  ))}
                </SectionAR>
              )}
              {false && (
                <SectionAR titleText={labels.diseases} icon="coronavirus">
                  {parsed.diseases.map((d, i) => (
                    <View key={`dis-${i}`} style={styles.listItemAR}>
                      <MaterialIcons name="science" size={18} color={GlobalColors.error} />
                      <Text style={styles.listTextAR}>{d}</Text>
                    </View>
                  ))}
                </SectionAR>
              )}
              {parsed.summary && (
                <SectionAR titleText={labels.summary} icon="summarize">
                  <View style={styles.summaryBoxAR}>
                    <Text style={styles.summaryTextAR}>{parsed.summary}</Text>
                  </View>
                </SectionAR>
              )}
            </ScrollView>
          )}

          {!loading && !error && !parsed && aiText && (
            <ScrollView style={styles.scrollViewAR} contentContainerStyle={styles.scrollContentAR}>
              {range && (
                <Text style={styles.rangeTextAR}>
                  النطاق: {range.from} → {range.to}
                </Text>
              )}
              <View style={styles.disclaimerContainerAR}>
                <MaterialIcons name="info" size={18} color={GlobalColors.warning} />
                <Text style={styles.disclaimerTextAR}>
                  ملاحظة: أنا مساعد ذكاء اصطناعي. هذا ملخص عام للبيانات المقدمة لأغراض المعلومات فقط. لأي استفسار، يرجى استشارة مختص مؤهل.
                </Text>
              </View>
              <View style={styles.summaryBoxAR}>
                <Text 
                  style={styles.rawTextAR}
                  textBreakStrategy="highQuality"
                  allowFontScaling={true}
                  numberOfLines={0}
                >
                  {aiText}
                </Text>
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );

  // Return appropriate modal based on language
  return language === 'ar' ? renderArabicModal() : renderEnglishModal();
};

const styles = StyleSheet.create({
  // Shared styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 16,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
  retryText: {
    color: '#fff',
    fontFamily: 'Tajawal-Medium',
    fontSize: 14,
  },
  dateRangeButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: '#F5F5F5',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  dateRangeButtonActive: {
    backgroundColor: GlobalColors.primary,
    borderColor: GlobalColors.primary,
  },
  dateRangeButtonText: {
    color: GlobalColors.mediumGrey,
    fontSize: 13,
    fontFamily: 'Tajawal-Medium',
  },
  dateRangeButtonTextActive: {
    color: '#fff',
    fontFamily: 'Tajawal-Bold',
  },

  // English Modal Styles (LTR)
  modalContentEN: {
    backgroundColor: GlobalColors.surface,
    borderRadius: 16,
    padding: 20,
    maxHeight: '85%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  modalHeaderEN: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  modalTitleEN: {
    color: GlobalColors.primary,
    fontSize: 18,
    fontWeight: '700',
    fontFamily: 'Tajawal-Bold',
    flex: 1,
  },
  dateRangeSelectorEN: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 16,
    gap: 8,
  },
  loadingTextEN: {
    marginTop: 12,
    color: GlobalColors.mediumGrey,
    fontFamily: 'Tajawal-Regular',
    fontSize: 14,
  },
  errorContainerEN: {
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  errorTextEN: {
    color: GlobalColors.error,
    fontFamily: 'Tajawal-Regular',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'left',
  },
  retryButtonEN: {
    marginTop: 12,
    alignSelf: 'flex-start',
    backgroundColor: GlobalColors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  scrollViewEN: {
    marginTop: 8,
    paddingHorizontal: 4,
  },
  scrollContentEN: {
    paddingBottom: 12,
  },
  rangeTextEN: {
    color: GlobalColors.mediumGrey,
    marginBottom: 12,
    fontFamily: 'Tajawal-Regular',
    fontSize: 12,
  },
  disclaimerContainerEN: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFF9E6',
    borderLeftWidth: 3,
    borderLeftColor: GlobalColors.warning,
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
    marginTop: 8,
  },
  disclaimerTextEN: {
    flex: 1,
    marginLeft: 10,
    color: GlobalColors.darkGrey,
    fontSize: 13,
    lineHeight: 20,
    fontFamily: 'Tajawal-Regular',
  },
  sectionEN: {
    marginBottom: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
    width: '100%',
  },
  sectionHeaderEN: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    width: '100%',
  },
  sectionTitleEN: {
    color: GlobalColors.primary,
    marginLeft: 8,
    fontWeight: '700',
    fontFamily: 'Tajawal-Bold',
    fontSize: 16,
    flex: 1,
  },
  chipContainerEN: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  chipEN: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 8,
    marginBottom: 8,
  },
  chipTextEN: {
    marginLeft: 6,
    fontWeight: '600',
    fontSize: 13,
    fontFamily: 'Tajawal-Medium',
  },
  listItemEN: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
    paddingLeft: 4,
  },
  listTextEN: {
    color: GlobalColors.darkGrey,
    marginLeft: 10,
    lineHeight: 22,
    fontFamily: 'Tajawal-Regular',
    fontSize: 14,
    flex: 1,
  },
  summaryBoxEN: {
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    padding: 16,
    width: '100%',
  },
  summaryTextEN: {
    color: GlobalColors.darkGrey,
    lineHeight: 24,
    fontFamily: 'Tajawal-Regular',
    fontSize: 14,
  },
  rawTextEN: {
    color: GlobalColors.darkGrey,
    lineHeight: 22,
    fontFamily: 'Tajawal-Regular',
    fontSize: 14,
  },

  // Arabic Modal Styles (Hard Right Aligned)
  modalContentAR: {
    backgroundColor: GlobalColors.surface,
    borderRadius: 16,
    padding: 20,
    maxHeight: '85%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  modalHeaderAR: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginBottom: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  modalTitleAR: {
    color: GlobalColors.primary,
    fontSize: 18,
    fontWeight: '700',
    fontFamily: 'Tajawal-Bold',
    flex: 1,
    textAlign: 'right',
    marginLeft: 16,
    alignSelf: 'flex-end',
  },
  closeButtonAR: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight:6,
    marginLeft:6,
  },
  dateRangeSelectorAR: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 16,
    gap: 8,
  },
  loadingTextAR: {
    marginTop: 12,
    color: GlobalColors.mediumGrey,
    fontFamily: 'Tajawal-Regular',
    fontSize: 14,
    textAlign: 'right',
    width: '100%',
    alignSelf: 'flex-end',
  },
  errorContainerAR: {
    paddingVertical: 16,
    paddingHorizontal: 16,
    alignItems: 'flex-end',
    alignSelf: 'flex-end',
    width: '100%',
  },
  errorTextAR: {
    color: GlobalColors.error,
    fontFamily: 'Tajawal-Regular',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'right',
    width: '100%',
    alignSelf: 'flex-end',
  },
  retryButtonAR: {
    marginTop: 12,
    alignSelf: 'flex-end',
    backgroundColor: GlobalColors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  scrollViewAR: {
    marginTop: 8,
    paddingHorizontal: 4,
  },
  scrollContentAR: {
    paddingBottom: 12,
    width: '100%',
  },
  rangeTextAR: {
    color: GlobalColors.mediumGrey,
    marginBottom: 12,
    fontFamily: 'Tajawal-Regular',
    fontSize: 12,
    textAlign: 'right',
    alignSelf: 'flex-end',
    width: '100%',
  },
  disclaimerContainerAR: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    backgroundColor: '#FFF9E6',
    borderLeftWidth: 0,
    borderRightWidth: 3,
    borderRightColor: GlobalColors.warning,
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
    marginTop: 8,
    alignSelf: 'flex-end',
    width: '100%',
  },
  disclaimerTextAR: {
    flex: 1,
    marginLeft: 0,
    marginRight: 10,
    color: GlobalColors.darkGrey,
    fontSize: 13,
    lineHeight: 20,
    fontFamily: 'Tajawal-Regular',
    textAlign: 'right',
    alignSelf: 'stretch',
  },
  sectionAR: {
    marginBottom: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
    width: '100%',
  },
  sectionHeaderAR: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginBottom: 12,
    width: '100%',
  },
  sectionTitleAR: {
    color: GlobalColors.primary,
    marginLeft: 8,
    marginRight: 0,
    fontWeight: '700',
    fontFamily: 'Tajawal-Bold',
    fontSize: 16,
    textAlign: 'right',
  },
  sectionContentAR: {
    width: '100%',
  },
  chipContainerAR: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    width: '100%',
  },
  chipAR: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 0,
    marginLeft: 8,
    marginBottom: 8,
  },
  chipTextAR: {
    marginLeft: 0,
    marginRight: 6,
    fontWeight: '600',
    fontSize: 13,
    fontFamily: 'Tajawal-Medium',
    textAlign: 'right',
  },
  chipEmojiAR: {
    fontSize: 16,
    marginRight: 0,
    marginLeft: 6,
  },
  listItemAR: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    marginBottom: 10,
    paddingLeft: 0,
    paddingRight: 4,
    width: '100%',
    justifyContent: 'flex-end',
  },
  listTextAR: {
    color: GlobalColors.darkGrey,
    marginLeft: 0,
    marginRight: 10,
    lineHeight: 22,
    fontFamily: 'Tajawal-Regular',
    fontSize: 14,
    flex: 1,
    textAlign: 'right',
    alignSelf: 'stretch',
  },
  summaryBoxAR: {
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    padding: 16,
    width: '100%',
    alignItems: 'stretch',
    alignSelf: 'stretch',
  },
  summaryTextAR: {
    color: GlobalColors.darkGrey,
    lineHeight: 24,
    fontFamily: 'Tajawal-Regular',
    fontSize: 14,
    textAlign: 'right',
    width: '100%',
    alignSelf: 'stretch',
  },
  rawTextAR: {
    color: GlobalColors.darkGrey,
    lineHeight: 24,
    fontFamily: 'Tajawal-Regular',
    fontSize: 14,
    textAlign: 'right',
    width: '100%',
    flexWrap: 'wrap',
    writingDirection: 'rtl',
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
  retryText: {
    color: '#fff',
    fontFamily: 'Tajawal-Medium',
    fontSize: 14,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default DetailedVitalsModal;


