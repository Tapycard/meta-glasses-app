import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Image,
  StyleSheet,
  Dimensions,
  Animated,
  ActivityIndicator,
} from 'react-native';

const { width, height } = Dimensions.get('window');

const CustomSplashScreen = ({ onFinish }) => {
  const [showLoader, setShowLoader] = useState(false);
  const logoOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const logoTimeout = setTimeout(() => {
      Animated.timing(logoOpacity, {
        toValue: 0,
        duration: 500,
        useNativeDriver: true,
      }).start(() => {
        // Defer state update to avoid useInsertionEffect warning
        setTimeout(() => setShowLoader(true), 0);
      });
    }, 2000);

    const finishTimeout = setTimeout(() => {
      onFinish();
    }, 3500);

    return () => {
      clearTimeout(logoTimeout);
      clearTimeout(finishTimeout);
    };
  }, []);

  return (
    <View style={styles.container}>
      {!showLoader && (
        <Animated.Image
          source={require('../assets/splashlogo.png')}
          style={[styles.logo, { opacity: logoOpacity }]}
        />
      )}

      {showLoader && (
        <ActivityIndicator size={80} color="#ffffff" />
      )}
    </View>
  );
};

export default CustomSplashScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'black',
    justifyContent: 'center',
    alignItems: 'center',
  },
  logo: {
    width: width * 1.2,
    height: height * 0.7,
    resizeMode: 'contain',
  },
});