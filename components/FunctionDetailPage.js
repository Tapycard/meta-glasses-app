import { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Animated,
  Easing,
  BackHandler,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { UI, SHADOW_SM } from "../styles/ui";
import { PressableScale, FadeInView } from "./motion";
import { useLanguage } from "../context/LanguageContext";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

// Full-screen page that slides in over the Functions list (like a navigation push)
export default function FunctionDetailPage({
  visible,
  onClose,
  title,
  icon,
  colors,
  categoryLabel,
  helperText,
  primaryLabel,
  onPrimary,
  primaryDisabled,
  primaryLoading,
  instantNote,
  sectionLabel,
  children,
}) {
  const insets = useSafeAreaInsets();
  const { isRTL } = useLanguage();
  const progress = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) setMounted(true);
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 320 : 240,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
  }, [visible, progress]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  if (!mounted) return null;

  const direction = isRTL ? -1 : 1;
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [SCREEN_WIDTH * direction, 0],
  });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={visible ? "auto" : "none"}>
      <Animated.View
        style={[styles.scrim, { opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }) }]}
      />
      <Animated.View style={[styles.page, { transform: [{ translateX }] }]}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <PressableScale onPress={onClose} style={styles.backButton} accessibilityLabel="Back">
            <Ionicons name={isRTL ? "arrow-forward" : "arrow-back"} size={20} color={UI.ink} />
          </PressableScale>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title}
          </Text>
          <View style={styles.headerSpacer} />
        </View>

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <FadeInView delay={120} style={styles.hero}>
              <View style={[styles.heroAccent, { backgroundColor: colors?.fg || UI.ink }]} />
              <View style={styles.heroRow}>
                <View style={[styles.heroIcon, { backgroundColor: colors?.bg || UI.fill }]}>
                  {icon}
                </View>
                <View style={styles.heroText}>
                  {categoryLabel ? (
                    <Text style={[styles.categoryText, { color: colors?.fg || UI.ink }]}>
                      {categoryLabel}
                    </Text>
                  ) : null}
                  <Text style={styles.heroTitle} numberOfLines={2}>
                    {title}
                  </Text>
                </View>
              </View>
              {helperText ? (
                <View style={styles.helperRow}>
                  <Ionicons name="information-circle-outline" size={16} color={UI.muted} />
                  <Text style={styles.helper}>{helperText}</Text>
                </View>
              ) : null}
            </FadeInView>

            <FadeInView delay={200}>
              <Text style={styles.sectionLabel}>{sectionLabel}</Text>
              <View style={styles.card}>{children}</View>
            </FadeInView>

            {instantNote ? (
              <FadeInView delay={260} style={styles.note}>
                <Ionicons name="flash-outline" size={16} color={UI.care} />
                <Text style={styles.noteText}>{instantNote}</Text>
              </FadeInView>
            ) : null}
          </ScrollView>

          {primaryLabel ? (
            <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
              <PressableScale
                onPress={onPrimary}
                disabled={primaryDisabled || primaryLoading}
                style={styles.primaryButton}
              >
                {primaryLoading ? (
                  <ActivityIndicator color={UI.bg} />
                ) : (
                  <>
                    <Ionicons name="checkmark-circle" size={20} color={UI.bg} />
                    <Text style={styles.primaryText}>{primaryLabel}</Text>
                  </>
                )}
              </PressableScale>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(17, 17, 20, 0.25)",
  },
  page: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: UI.canvas,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: UI.bg,
    borderBottomWidth: 1,
    borderBottomColor: UI.line,
    zIndex: 2,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: UI.fill,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    marginHorizontal: 12,
    fontFamily: "Tajawal-Bold",
    fontSize: 17,
    color: UI.ink,
    textAlign: "center",
  },
  headerSpacer: {
    width: 42,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
  },
  hero: {
    padding: 16,
    paddingTop: 18,
    borderRadius: 22,
    backgroundColor: UI.bg,
    borderWidth: 1,
    borderColor: UI.line,
    overflow: "hidden",
  },
  heroAccent: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 4,
  },
  heroRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  heroIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  heroText: {
    flex: 1,
    marginStart: 14,
  },
  categoryText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 12,
    textAlign: "left",
  },
  heroTitle: {
    marginTop: 1,
    fontFamily: "Tajawal-Bold",
    fontSize: 20,
    lineHeight: 26,
    color: UI.ink,
    textAlign: "left",
  },
  helperRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: UI.line,
  },
  helper: {
    flex: 1,
    marginStart: 6,
    fontFamily: "Tajawal-Regular",
    fontSize: 13,
    lineHeight: 19,
    color: UI.muted,
    textAlign: "left",
  },
  sectionLabel: {
    marginTop: 20,
    marginBottom: 8,
    marginStart: 4,
    fontFamily: "Tajawal-Bold",
    fontSize: 13,
    color: UI.muted,
    textAlign: "left",
  },
  card: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 22,
    backgroundColor: UI.bg,
    borderWidth: 1,
    borderColor: UI.line,
  },
  note: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: UI.careSoft,
  },
  noteText: {
    flex: 1,
    marginStart: 8,
    fontFamily: "Tajawal-Medium",
    fontSize: 13,
    color: UI.care,
    textAlign: "left",
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: UI.bg,
    borderTopWidth: 1,
    borderTopColor: UI.line,
    shadowColor: "#111114",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 8,
  },
  primaryButton: {
    height: 56,
    borderRadius: 18,
    backgroundColor: UI.ink,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    ...SHADOW_SM,
  },
  primaryText: {
    marginStart: 8,
    fontFamily: "Tajawal-Bold",
    fontSize: 16,
    color: UI.bg,
  },
});
