import { createContext, useState, useContext, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { I18nManager, Alert } from 'react-native';
import * as Updates from 'expo-updates';
import i18n from '../i18n';

export const LanguageContext = createContext();

const RTL_LANGUAGES = ['ar', 'he', 'fa', 'ur'];

export const LanguageProvider = ({ children }) => {
  const [currentLanguage, setCurrentLanguage] = useState('en');
  const [isLoading, setIsLoading] = useState(true);
  const [pendingRestart, setPendingRestart] = useState(false);

  useEffect(() => {
    loadSavedLanguage();
  }, []);

  const loadSavedLanguage = async () => {
    try {
      const savedLanguage = await AsyncStorage.getItem('app_language');
      if (savedLanguage) {
        setCurrentLanguage(savedLanguage);
        i18n.locale = savedLanguage;
      } else {
        setCurrentLanguage('en');
        i18n.locale = 'en';
      }
    } catch (error) {
      console.error('Error loading saved language:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const changeLanguage = async (languageCode) => {
    try {
      const isRTLLanguage = RTL_LANGUAGES.includes(languageCode);
      const currentIsRTL = I18nManager.isRTL;

      // Update language state and i18n
      setCurrentLanguage(languageCode);
      i18n.locale = languageCode;
      await AsyncStorage.setItem('app_language', languageCode);

      // Handle RTL change - requires app reload
      if (isRTLLanguage !== currentIsRTL) {
        I18nManager.allowRTL(isRTLLanguage);
        I18nManager.forceRTL(isRTLLanguage);
        
        // Try to reload app
        try {
          await Updates.reloadAsync();
        } catch (e) {
          // Updates.reloadAsync may not work in dev builds
          setPendingRestart(true);
          Alert.alert(
            isRTLLanguage ? 'إعادة تشغيل مطلوبة' : 'Restart Required',
            isRTLLanguage 
              ? 'يرجى إعادة تشغيل التطبيق لتطبيق تغييرات اللغة'
              : 'Please restart the app to apply language changes',
            [{ text: isRTLLanguage ? 'حسناً' : 'OK' }]
          );
        }
      }
    } catch (error) {
      console.error('Error changing language:', error);
    }
  };

  const isRTL = RTL_LANGUAGES.includes(currentLanguage);

  return (
    <LanguageContext.Provider
      value={{
        currentLanguage,
        changeLanguage,
        isLoading,
        t: (key, options) => i18n.t(key, options),
        isRTL,
        pendingRestart,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
