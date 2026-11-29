import { useEffect, useRef } from "react";
import {
  View,
  Text,
  Image,
  Pressable,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  Animated,
  Easing,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { UI } from "../styles/ui";
import { useLanguage } from "../context/LanguageContext";

const LANGUAGES = [
  { code: "en", label: "EN" },
  { code: "ar", label: "ع" },
];

function LanguageSwitch() {
  const { currentLanguage, changeLanguage } = useLanguage();

  return (
    <View style={styles.langSwitch}>
      {LANGUAGES.map(({ code, label }) => {
        const active = currentLanguage === code;
        return (
          <Pressable
            key={code}
            onPress={() => !active && changeLanguage(code)}
            style={[styles.langOption, active && styles.langOptionActive]}
            hitSlop={6}
            accessibilityLabel={code === "ar" ? "العربية" : "English"}
          >
            <Text style={[styles.langText, active && styles.langTextActive]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// Animated watch with pulsing "signal" rings
function PulseHero() {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 2400,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const ring = (delay) => {
    const p = Animated.modulo(Animated.add(pulse, delay), 1);
    return {
      opacity: p.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.5, 0.1, 0] }),
      transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.6] }) }],
    };
  };

  return (
    <View style={styles.hero}>
      <Animated.View style={[styles.heroRing, ring(0)]} />
      <Animated.View style={[styles.heroRing, ring(0.5)]} />
      <View style={styles.heroDisc}>
        <Ionicons name="watch-outline" size={40} color={UI.bg} />
      </View>
      <View style={[styles.heroBadge, styles.heroBadgeTop]}>
        <Ionicons name="location" size={14} color={UI.ink} />
      </View>
      <View style={[styles.heroBadge, styles.heroBadgeBottom]}>
        <Ionicons name="shield-checkmark" size={14} color={UI.success} />
      </View>
    </View>
  );
}

// Shared shell for the auth screens
export default function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  showHero = true,
  topSlot,
}) {
  const insets = useSafeAreaInsets();
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fade, {
      toValue: 1,
      duration: 500,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [fade]);

  const slide = fade.interpolate({ inputRange: [0, 1], outputRange: [24, 0] });

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <Image
              source={require("../assets/tapy-aman-watch-logo.png")}
              style={styles.logo}
            />
            <LanguageSwitch />
          </View>

          <Animated.View style={{ opacity: fade, transform: [{ translateY: slide }] }}>
            {showHero && <PulseHero />}
            {topSlot}
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            <View style={styles.form}>{children}</View>
          </Animated.View>

          <View style={styles.spacer} />
          {footer}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: UI.bg,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  logo: {
    width: 150,
    height: 32,
    resizeMode: "contain",
    tintColor: UI.ink,
  },
  langSwitch: {
    flexDirection: "row",
    padding: 3,
    borderRadius: 999,
    backgroundColor: UI.fill,
  },
  langOption: {
    minWidth: 38,
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  langOptionActive: {
    backgroundColor: UI.bg,
    shadowColor: UI.ink,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  langText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 13,
    color: UI.faint,
  },
  langTextActive: {
    color: UI.ink,
  },
  hero: {
    height: 190,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
    marginBottom: 8,
  },
  heroRing: {
    position: "absolute",
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 1.5,
    borderColor: UI.ink,
  },
  heroDisc: {
    width: 96,
    height: 96,
    borderRadius: 32,
    backgroundColor: UI.ink,
    alignItems: "center",
    justifyContent: "center",
    transform: [{ rotate: "-6deg" }],
    shadowColor: UI.ink,
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 12,
  },
  heroBadge: {
    position: "absolute",
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: UI.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 5,
  },
  heroBadgeTop: {
    top: 38,
    end: "30%",
  },
  heroBadgeBottom: {
    bottom: 38,
    start: "30%",
  },
  title: {
    fontFamily: "Tajawal-Bold",
    fontSize: 30,
    lineHeight: 38,
    color: UI.ink,
    textAlign: "left",
  },
  subtitle: {
    marginTop: 2,
    fontFamily: "Tajawal-Regular",
    fontSize: 15,
    lineHeight: 22,
    color: UI.muted,
    textAlign: "left",
  },
  form: {
    marginTop: 24,
  },
  spacer: {
    flexGrow: 1,
    minHeight: 16,
  },
});
