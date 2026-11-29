import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { GlobalColors } from '../styles/global';
import { SharedHeader } from '../components/SharedHeader';
import { useLanguage } from '../context/LanguageContext';
import * as Haptics from 'expo-haptics';
import DetailedVitalsModal from '../components/DetailedVitalsModal';

export const AIServicesScreen = ({ navigation }) => {
  const { t, isRTL, currentLanguage } = useLanguage();
  const [showDetailedVitalsModal, setShowDetailedVitalsModal] = useState(false);

  const handleAIMedicalAssistant = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    navigation.navigate('ChatbotScreen');
  };

  const handleDetailedMedicalDiagnosis = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowDetailedVitalsModal(true);
  };

  return (
    <View style={styles.container}>
      <SharedHeader
        title={t('aiServices.title')}
        showBackButton
        onBackPress={() => navigation.goBack()}
      />
      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
      >
        <View style={styles.headerSection}>
          <MaterialIcons name="smart-toy" size={60} color={GlobalColors.primary} />
          <Text style={[styles.title, { textAlign: isRTL ? 'left' : 'left' }]}>{t('aiServices.aiMedicalServices')}</Text>
          <Text style={[styles.subtitle, { textAlign: isRTL ? 'left' : 'left' }]}>
            {t('aiServices.chooseService')}
          </Text>
        </View>

        <View style={styles.optionsContainer}>
          <TouchableOpacity
            style={styles.optionCard}
            onPress={handleAIMedicalAssistant}
            activeOpacity={0.7}
          >
            <View style={styles.optionIconContainer}>
              <MaterialIcons name="chat" size={32} color={GlobalColors.primary} />
            </View>
            <Text style={[styles.optionTitle, { textAlign: isRTL ? 'left' : 'left' }]}>{t('aiServices.aiMedicalAssistant')}</Text>
            <Text style={[styles.optionDescription, { textAlign: isRTL ? 'left' : 'left' }]}>
              {t('aiServices.aiAssistantDescription')}
            </Text>
            <View style={{alignSelf: isRTL ? 'flex-end' : 'flex-end'}}>
              <MaterialIcons
                name={isRTL ? "arrow-back" : "arrow-forward"}
                size={24}
                color={GlobalColors.primary}
              />
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.optionCard}
            onPress={handleDetailedMedicalDiagnosis}
            activeOpacity={0.7}
          >
            <View style={styles.optionIconContainer}>
              <MaterialIcons name="medical-services" size={32} color={GlobalColors.primary} />
            </View>
            <Text style={[styles.optionTitle, { textAlign: isRTL ? 'left' : 'left' }]}>{t('aiServices.detailedMedicalDiagnosis')}</Text>
            <Text style={[styles.optionDescription, { textAlign: isRTL ? 'left' : 'left' }]}>
              {t('aiServices.detailedDiagnosisDescription')}
            </Text>
            <View style={[styles.optionArrow,{alignSelf: isRTL ? 'flex-end' : 'flex-end'}]}>
              <MaterialIcons
                name={isRTL ? "arrow-back" : "arrow-forward"}
                size={24}
                color={GlobalColors.primary}
              />
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Detailed Vitals Modal */}
      <DetailedVitalsModal
        isVisible={showDetailedVitalsModal}
        onClose={() => setShowDetailedVitalsModal(false)}
        language={currentLanguage}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: GlobalColors.background,
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    padding: 20,
    paddingBottom: 40,
  },
  headerSection: {
    alignItems: 'center',
    marginBottom: 30,
    marginTop: 20,
  },
  title: {
    fontSize: 28,
    fontFamily: 'Tajawal-Bold',
    color: GlobalColors.darkGrey,
    marginTop: 16,
    textAlign: 'left',
  },
  subtitle: {
    fontSize: 16,
    fontFamily: 'Tajawal-Regular',
    color: GlobalColors.darkGrey,
    marginTop: 12,
    textAlign: 'left',
    paddingHorizontal: 20,
    opacity: 0.7,
  },
  optionsContainer: {
    gap: 20,
  },
  optionCard: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 24,
    borderWidth: 2,
    borderColor: 'rgba(0, 0, 0, 0.1)',
    position: 'relative',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  optionIconContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(104, 109, 224, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  optionTitle: {
    fontSize: 22,
    fontFamily: 'Tajawal-Bold',
    color: GlobalColors.darkGrey,
    marginBottom: 8,
    textAlign: 'left',
  },
  optionDescription: {
    fontSize: 16,
    fontFamily: 'Tajawal-Regular',
    color: GlobalColors.darkGrey,
    opacity: 0.7,
    lineHeight: 24,
    marginBottom: 16,
    textAlign: 'left',
  },
});
