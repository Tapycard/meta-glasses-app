import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useStripe } from '@stripe/stripe-react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { GlobalColors } from '../styles/global';
import { SharedHeader } from '../components/SharedHeader';
import { useLanguage } from '../context/LanguageContext';
import Storage from '../utils/storage';
import * as Haptics from 'expo-haptics';

// ⚠️ SECURITY WARNING: Using secret key in frontend is ONLY for testing
// For production, you MUST use a backend server
const STRIPE_SECRET_KEY = process.env.EXPO_PUBLIC_STRIPE_SECRET_KEY ?? ''; // from .env (not in git)
const STRIPE_API_URL = 'https://api.stripe.com/v1';

// Single subscription plan
const SUBSCRIPTION_PRICE = 9.99;

export const SubscriptionScreen = ({ navigation }) => {
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [loading, setLoading] = useState(false);
  const [subscriptionStatus, setSubscriptionStatus] = useState(null);
  const [paymentInfo, setPaymentInfo] = useState(null);
  const { t, isRTL } = useLanguage();

  useEffect(() => {
    checkSubscriptionStatus();
  }, []);

  const checkSubscriptionStatus = async () => {
    try {
      const status = await Storage.getItem('subscription_status');
      setSubscriptionStatus(status);
      // Load payment info if it exists (temporary display only)
      const payment = await Storage.getItem('last_payment_info');
      if (payment) {
        setPaymentInfo(payment);
      }
    } catch (error) {
      console.error('Error checking subscription:', error);
    }
  };

  const createPaymentIntent = async (amount) => {
    try {
      console.log('Creating payment intent for amount:', amount);
      
      const formData = new URLSearchParams();
      formData.append('amount', Math.round(amount * 100));
      formData.append('currency', 'usd');
      formData.append('payment_method_types[]', 'card');
      
      const response = await fetch(`${STRIPE_API_URL}/payment_intents`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${STRIPE_SECRET_KEY}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formData.toString(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error?.message || 'Failed to create payment intent');
      }

      return {
        clientSecret: data.client_secret,
        paymentIntentId: data.id,
        amount: amount,
      };
    } catch (error) {
      console.error('Error creating payment intent:', error);
      throw error;
    }
  };

  const initializePaymentSheet = async (amount) => {
    try {
      const { clientSecret, paymentIntentId } = await createPaymentIntent(amount);

      if (!clientSecret) {
        throw new Error('Failed to create payment intent');
      }

      const { error: initError } = await initPaymentSheet({
        merchantDisplayName: 'AI Services Subscription',
        paymentIntentClientSecret: clientSecret,
        defaultBillingDetails: {
          name: 'Customer Name',
        },
        allowsDelayedPaymentMethods: true,
        applePay: Platform.OS === 'ios' ? {
          merchantCountryCode: 'US',
        } : undefined,
        googlePay: Platform.OS === 'android' ? {
          merchantCountryCode: 'US',
          testEnv: true,
        } : undefined,
      });

      if (initError) {
        console.error('Payment sheet init error:', initError);
        Alert.alert(t('subscription.paymentError'), `${t('subscription.failedToProcess')}: ${initError.message}`);
        return;
      }

      const { error: presentError } = await presentPaymentSheet();

      if (presentError) {
        if (presentError.code !== 'Canceled') {
          Alert.alert(t('subscription.paymentError'), presentError.message);
        }
      } else {
        // Payment successful!
        await handlePaymentSuccess(amount, paymentIntentId);
      }
    } catch (error) {
      console.error('Payment sheet error:', error);
      Alert.alert(
        t('subscription.error'),
        `${t('subscription.failedToProcess')}: ${error.message}\n\n${t('subscription.tryAgain')}`
      );
    }
  };

  const handleSubscribe = async () => {
    try {
      setLoading(true);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await initializePaymentSheet(SUBSCRIPTION_PRICE);
    } catch (error) {
      console.error('Error in subscription:', error);
      Alert.alert(
        t('subscription.paymentError'),
        `${t('subscription.failedToProcess')}: ${error.message}\n\n${t('subscription.tryAgain')}`,
        [
          {
            text: t('subscription.tryAgain'),
            onPress: () => handleSubscribe(),
          },
          { text: t('subscription.cancel'), style: 'cancel' },
        ]
      );
    } finally {
      setLoading(false);
    }
  };

  const handlePaymentSuccess = async (amount, paymentIntentId) => {
    try {
      // Save temporary payment info for display (will be shown once)
      const tempPaymentInfo = {
        amount: amount,
        paymentIntentId: paymentIntentId,
        paymentDate: new Date().toISOString(),
      };
      
      // Store temporarily for display
      await Storage.setItem('last_payment_info', tempPaymentInfo);
      setPaymentInfo(tempPaymentInfo);

      // Save subscription status (without payment details)
      const subscriptionData = {
        isSubscribed: true,
        subscriptionDate: new Date().toISOString(),
      };

      await Storage.setItem('subscription_status', subscriptionData);
      setSubscriptionStatus(subscriptionData);

      // Success haptic feedback
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      console.error('Error saving subscription:', error);
      Alert.alert(t('subscription.error'), t('subscription.paymentProcessedError'));
    }
  };

  // Show success screen if subscribed
  if (subscriptionStatus?.isSubscribed) {
    const subscriptionDate = new Date(subscriptionStatus.subscriptionDate);

    return (
      <View style={styles.container}>
        <SharedHeader
          title={t('subscription.subscription')}
          showBackButton
          onBackPress={() => navigation.goBack()}
        />
        <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer}>
          {/* Success Header */}
          <View style={[styles.successHeader, { alignItems: isRTL ? 'flex-end' : 'center' }]}>
            <View style={styles.successIconContainer}>
              <MaterialIcons name="check-circle" size={100} color={GlobalColors.success} />
            </View>
            <Text style={[styles.successTitle, { textAlign: isRTL ? 'right' : 'center' }]}>
              {t('subscription.paymentSuccessful')}
            </Text>
            <Text style={[styles.successSubtitle, { textAlign: isRTL ? 'right' : 'center' }]}>
              {t('subscription.thankYou')}
            </Text>
            <Text style={[styles.successMessage, { textAlign: isRTL ? 'right' : 'center' }]}>
              {t('subscription.paymentConfirmed')}
            </Text>
          </View>

          {/* Payment Details Card - Show only if payment info exists */}
          {paymentInfo && (
            <View style={[styles.detailsCard, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}>
              <View style={[styles.cardHeader, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                <MaterialIcons name="receipt" size={24} color={GlobalColors.primary} />
                <Text style={[styles.cardTitle, { textAlign: isRTL ? 'right' : 'left' }]}>
                  {t('subscription.paymentDetails')}
                </Text>
              </View>
              
              <View style={styles.detailsRow}>
                <View style={[styles.detailItem, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                  <MaterialIcons name="attach-money" size={20} color={GlobalColors.darkGrey} />
                  <View style={styles.detailContent}>
                    <Text style={[styles.detailLabel, { textAlign: isRTL ? 'right' : 'left' }]}>
                      {t('subscription.amountPaid')}
                    </Text>
                    <Text style={[styles.detailValue, { textAlign: isRTL ? 'right' : 'left' }]}>
                      ${paymentInfo.amount.toFixed(2)}
                    </Text>
                  </View>
                </View>

                <View style={[styles.detailItem, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                  <MaterialIcons name="event" size={20} color={GlobalColors.darkGrey} />
                  <View style={styles.detailContent}>
                    <Text style={[styles.detailLabel, { textAlign: isRTL ? 'right' : 'left' }]}>
                      {t('subscription.subscriptionDate')}
                    </Text>
                    <Text style={[styles.detailValue, { textAlign: isRTL ? 'right' : 'left' }]}>
                      {subscriptionDate.toLocaleDateString()}
                    </Text>
                  </View>
                </View>

                <View style={[styles.detailItem, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                  <MaterialIcons name="receipt-long" size={20} color={GlobalColors.darkGrey} />
                  <View style={styles.detailContent}>
                    <Text style={[styles.detailLabel, { textAlign: isRTL ? 'right' : 'left' }]}>
                      {t('subscription.stripePaymentId')}
                    </Text>
                    <Text style={[styles.detailValue, { textAlign: isRTL ? 'right' : 'left' }, styles.paymentIdText]}>
                      {paymentInfo.paymentIntentId}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          )}

          {/* Features Unlocked Card */}
          <View style={[styles.featuresCard, { alignItems: isRTL ? 'flex-end' : 'flex-start' }]}>
            <View style={[styles.cardHeader, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
              <MaterialIcons name="star" size={24} color={GlobalColors.primary} />
              <Text style={[styles.cardTitle, { textAlign: isRTL ? 'right' : 'left' }]}>
                {t('subscription.featuresUnlocked')}
              </Text>
            </View>
            
            <View style={styles.featuresList}>
              <View style={[styles.featureRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                <MaterialIcons name="check-circle" size={24} color={GlobalColors.success} />
                <Text style={[styles.featureText, { textAlign: isRTL ? 'right' : 'left' }]}>
                  {t('subscription.unlimitedAIChat')}
                </Text>
              </View>
              <View style={[styles.featureRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                <MaterialIcons name="check-circle" size={24} color={GlobalColors.success} />
                <Text style={[styles.featureText, { textAlign: isRTL ? 'right' : 'left' }]}>
                  {t('subscription.support247')}
                </Text>
              </View>
              <View style={[styles.featureRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                <MaterialIcons name="check-circle" size={24} color={GlobalColors.success} />
                <Text style={[styles.featureText, { textAlign: isRTL ? 'right' : 'left' }]}>
                  {t('aiServices.aiMedicalAssistant')}
                </Text>
              </View>
              <View style={[styles.featureRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                <MaterialIcons name="check-circle" size={24} color={GlobalColors.success} />
                <Text style={[styles.featureText, { textAlign: isRTL ? 'right' : 'left' }]}>
                  {t('aiServices.detailedMedicalDiagnosis')}
                </Text>
              </View>
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.actionButtonsContainer}>
            <TouchableOpacity
              style={[styles.primaryButton, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                navigation.navigate('AIServicesScreen');
              }}
            >
              <MaterialIcons name="smart-toy" size={24} color="white" />
              <Text style={styles.primaryButtonText}>{t('subscription.exploreServices')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.secondaryButton, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                navigation.navigate('ChatbotScreen');
              }}
            >
              <MaterialIcons name="chat" size={24} color={GlobalColors.primary} />
              <Text style={[styles.secondaryButtonText, { color: GlobalColors.primary }]}>
                {t('subscription.goToAIChat')}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    );
  }

  // Show subscribe screen
  return (
    <View style={styles.container}>
      <SharedHeader
        title={t('subscription.title')}
        showBackButton
        onBackPress={() => navigation.goBack()}
      />
      <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer}>
        <View style={styles.headerSection}>
          <MaterialIcons name="smart-toy" size={60} color={GlobalColors.primary} />
          <Text style={[styles.title, { textAlign: isRTL ? 'right' : 'center' }]}>
            {t('subscription.unlockAIServices')}
          </Text>
          <Text style={[styles.subtitle, { textAlign: isRTL ? 'right' : 'center' }]}>
            {t('subscription.subscribeDescription')}
          </Text>
        </View>

        {/* Features List */}
        <View style={styles.featuresCard}>
          <View style={[styles.cardHeader, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
            <MaterialIcons name="star" size={24} color={GlobalColors.primary} />
            <Text style={[styles.cardTitle, { textAlign: isRTL ? 'right' : 'left' }]}>
              {t('subscription.whatYouGet')}
            </Text>
          </View>
          
          <View style={styles.featuresList}>
            <View style={[styles.featureRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
              <MaterialIcons name="check-circle" size={24} color={GlobalColors.success} />
              <Text style={[styles.featureText, { textAlign: isRTL ? 'right' : 'left' }]}>
                {t('subscription.unlimitedAIChat')}
              </Text>
            </View>
            <View style={[styles.featureRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
              <MaterialIcons name="check-circle" size={24} color={GlobalColors.success} />
              <Text style={[styles.featureText, { textAlign: isRTL ? 'right' : 'left' }]}>
                {t('subscription.support247')}
              </Text>
            </View>
            <View style={[styles.featureRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
              <MaterialIcons name="check-circle" size={24} color={GlobalColors.success} />
              <Text style={[styles.featureText, { textAlign: isRTL ? 'right' : 'left' }]}>
                {t('aiServices.aiMedicalAssistant')}
              </Text>
            </View>
            <View style={[styles.featureRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
              <MaterialIcons name="check-circle" size={24} color={GlobalColors.success} />
              <Text style={[styles.featureText, { textAlign: isRTL ? 'right' : 'left' }]}>
                {t('aiServices.detailedMedicalDiagnosis')}
              </Text>
            </View>
          </View>
        </View>

        {/* Subscribe Button */}
        <TouchableOpacity
          style={[styles.subscribeButton, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}
          onPress={handleSubscribe}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="white" />
          ) : (
            <>
              <Text style={styles.subscribeButtonText}>{t('subscription.subscribeNow')}</Text>
              <MaterialIcons name={isRTL ? "arrow-back" : "arrow-forward"} size={20} color="white" />
            </>
          )}
        </TouchableOpacity>

        <View style={[styles.infoContainer, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          <MaterialIcons name="info" size={20} color={GlobalColors.primary} />
          <Text style={[styles.infoText, { textAlign: isRTL ? 'right' : 'left' }]}>
            {t('subscription.securePayment')}
          </Text>
        </View>
      </ScrollView>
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
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 16,
    fontFamily: 'Tajawal-Regular',
    color: GlobalColors.darkGrey,
    marginTop: 12,
    textAlign: 'center',
    paddingHorizontal: 20,
    opacity: 0.7,
  },
  featuresCard: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 24,
    marginBottom: 30,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    gap: 12,
  },
  cardTitle: {
    fontSize: 20,
    fontFamily: 'Tajawal-Bold',
    color: GlobalColors.darkGrey,
    textAlign: 'left',
  },
  featuresList: {
    gap: 16,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '100%',
  },
  featureText: {
    fontSize: 16,
    fontFamily: 'Tajawal-Regular',
    color: GlobalColors.darkGrey,
    flex: 1,
    minWidth: 0,
  },
  subscribeButton: {
    backgroundColor: GlobalColors.primary,
    borderRadius: 16,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    marginBottom: 20,
  },
  subscribeButtonText: {
    color: 'white',
    fontSize: 18,
    fontFamily: 'Tajawal-Bold',
  },
  infoContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(104, 109, 224, 0.1)',
    padding: 16,
    borderRadius: 12,
    gap: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 14,
    fontFamily: 'Tajawal-Regular',
    color: GlobalColors.darkGrey,
    lineHeight: 20,
  },
  successHeader: {
    alignItems: 'center',
    paddingVertical: 30,
    marginBottom: 20,
  },
  successIconContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: `${GlobalColors.success}15`,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  successTitle: {
    fontSize: 32,
    fontFamily: 'Tajawal-Bold',
    color: GlobalColors.darkGrey,
    marginBottom: 8,
    textAlign: 'center',
  },
  successSubtitle: {
    fontSize: 20,
    fontFamily: 'Tajawal-Bold',
    color: GlobalColors.primary,
    marginBottom: 12,
    textAlign: 'center',
  },
  successMessage: {
    fontSize: 16,
    fontFamily: 'Tajawal-Regular',
    color: GlobalColors.darkGrey,
    opacity: 0.7,
    textAlign: 'center',
    paddingHorizontal: 20,
    lineHeight: 24,
  },
  detailsCard: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 24,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  detailsRow: {
    gap: 20,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    width: '100%',
  },
  detailContent: {
    flex: 1,
    minWidth: 0,
  },
  detailLabel: {
    fontSize: 14,
    fontFamily: 'Tajawal-Regular',
    color: GlobalColors.darkGrey,
    opacity: 0.6,
    marginBottom: 4,
  },
  detailValue: {
    fontSize: 16,
    fontFamily: 'Tajawal-Bold',
    color: GlobalColors.darkGrey,
  },
  paymentIdText: {
    fontSize: 12,
    fontFamily: 'Tajawal-Regular',
    opacity: 0.8,
  },
  actionButtonsContainer: {
    gap: 12,
    marginTop: 10,
  },
  primaryButton: {
    backgroundColor: GlobalColors.primary,
    borderRadius: 16,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  primaryButtonText: {
    color: 'white',
    fontSize: 18,
    fontFamily: 'Tajawal-Bold',
  },
  secondaryButton: {
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    borderWidth: 2,
    borderColor: GlobalColors.primary,
  },
  secondaryButtonText: {
    fontSize: 18,
    fontFamily: 'Tajawal-Bold',
  },
});
