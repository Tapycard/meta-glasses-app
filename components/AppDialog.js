import { useEffect, useRef, useState, useCallback } from "react";
import { View, Text, Modal, Pressable, StyleSheet, Animated, Easing, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { UI } from "../styles/ui";
import { useLanguage } from "../context/LanguageContext";

// Visual tone of a dialog, guessed from its title and buttons
const TONES = {
  error: { icon: "close-circle", fg: UI.danger, bg: UI.dangerSoft },
  success: { icon: "checkmark-circle", fg: UI.success, bg: UI.successSoft },
  warning: { icon: "warning", fg: "#D97706", bg: "#FFF6E5" },
  danger: { icon: "trash", fg: UI.danger, bg: UI.dangerSoft },
  info: { icon: "information-circle", fg: UI.care, bg: UI.careSoft },
};

const toneOf = (title = "", buttons = []) => {
  const text = String(title);
  if (buttons.some((b) => b?.style === "destructive")) return "danger";
  if (/error|failed|fail|invalid|خطأ|فشل|تعذر/i.test(text)) return "error";
  if (/success|done|saved|updated|created|نجاح|تم/i.test(text)) return "success";
  if (/warning|confirm|delete|remove|logout|sure|تحذير|تأكيد|حذف/i.test(text)) return "warning";
  return "info";
};

// Mounts once at the app root and replaces the native Alert.alert with a styled dialog.
// Existing Alert.alert(title, message, buttons, options) calls keep working unchanged.
export function AppDialogHost() {
  const { t } = useLanguage();
  const [queue, setQueue] = useState([]);
  const current = queue[0];
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const original = Alert.alert;
    Alert.alert = (title, message, buttons, options) => {
      setQueue((q) => [...q, { title, message, buttons, options, id: Date.now() + Math.random() }]);
    };
    return () => {
      Alert.alert = original;
    };
  }, []);

  useEffect(() => {
    if (!current) return;
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [current, anim]);

  const close = useCallback(
    (button) => {
      Animated.timing(anim, { toValue: 0, duration: 150, useNativeDriver: true }).start(() => {
        setQueue((q) => q.slice(1));
        // Run the button's action after the dialog has gone
        if (button?.onPress) setTimeout(() => button.onPress(), 60);
      });
    },
    [anim]
  );

  if (!current) return null;

  const buttons =
    Array.isArray(current.buttons) && current.buttons.length
      ? current.buttons
      : [{ text: t("common.ok") || "OK" }];
  const tone = TONES[toneOf(current.title, buttons)];
  const cancelButton = buttons.find((b) => b?.style === "cancel");
  const dismissable = buttons.length === 1 || !!cancelButton || current.options?.cancelable;
  const stacked = buttons.length > 2;

  // Put the cancel button first (left) and the main action last (right)
  const ordered = stacked
    ? buttons
    : [...buttons].sort((a, b) => (a?.style === "cancel" ? -1 : b?.style === "cancel" ? 1 : 0));

  const onBackdrop = () => {
    if (!dismissable) return;
    close(cancelButton || (buttons.length === 1 ? buttons[0] : null));
  };

  return (
    <Modal transparent visible animationType="none" onRequestClose={onBackdrop} statusBarTranslucent>
      <Animated.View style={[styles.backdrop, { opacity: anim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onBackdrop} />
        <Animated.View
          style={[
            styles.card,
            {
              opacity: anim,
              transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }],
            },
          ]}
        >
          <View style={[styles.iconWrap, { backgroundColor: tone.bg }]}>
            <Ionicons name={tone.icon} size={30} color={tone.fg} />
          </View>
          {current.title ? <Text style={styles.title}>{String(current.title)}</Text> : null}
          {current.message ? <Text style={styles.message}>{String(current.message)}</Text> : null}

          <View style={[styles.buttons, stacked && styles.buttonsStacked]}>
            {ordered.map((b, i) => {
              const isCancel = b?.style === "cancel";
              const isDestructive = b?.style === "destructive";
              const isPrimary = !isCancel && (stacked ? i === 0 : i === ordered.length - 1);
              return (
                <Pressable
                  key={`${b?.text}-${i}`}
                  onPress={() => close(b)}
                  style={({ pressed }) => [
                    styles.button,
                    !stacked && styles.buttonFlex,
                    isPrimary && { backgroundColor: isDestructive ? UI.danger : UI.ink },
                    !isPrimary && styles.buttonSecondary,
                    isDestructive && !isPrimary && { backgroundColor: UI.dangerSoft },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Text
                    style={[
                      styles.buttonText,
                      isPrimary && { color: UI.bg },
                      isDestructive && !isPrimary && { color: UI.danger },
                    ]}
                    numberOfLines={1}
                  >
                    {b?.text || "OK"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

// Matching style for react-native-toast-message
const ToastCard = ({ text1, text2, tone }) => (
  <View style={styles.toast}>
    <View style={[styles.toastIcon, { backgroundColor: tone.bg }]}>
      <Ionicons name={tone.icon} size={20} color={tone.fg} />
    </View>
    <View style={styles.toastText}>
      {text1 ? <Text style={styles.toastTitle} numberOfLines={1}>{text1}</Text> : null}
      {text2 ? <Text style={styles.toastBody} numberOfLines={2}>{text2}</Text> : null}
    </View>
  </View>
);

export const toastConfig = {
  success: (p) => <ToastCard {...p} tone={TONES.success} />,
  error: (p) => <ToastCard {...p} tone={TONES.error} />,
  info: (p) => <ToastCard {...p} tone={TONES.info} />,
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    backgroundColor: "rgba(17,17,20,0.45)",
  },
  card: {
    width: "100%",
    maxWidth: 360,
    alignItems: "center",
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 18,
    borderRadius: 28,
    backgroundColor: UI.bg,
    shadowColor: "#111114",
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.2,
    shadowRadius: 30,
    elevation: 20,
  },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  title: {
    fontFamily: "Tajawal-Bold",
    fontSize: 19,
    lineHeight: 25,
    color: UI.ink,
    textAlign: "center",
  },
  message: {
    marginTop: 6,
    fontFamily: "Tajawal-Regular",
    fontSize: 15,
    lineHeight: 22,
    color: UI.muted,
    textAlign: "center",
  },
  buttons: {
    flexDirection: "row",
    alignSelf: "stretch",
    gap: 10,
    marginTop: 22,
  },
  buttonsStacked: {
    flexDirection: "column",
  },
  button: {
    height: 50,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  buttonFlex: {
    flex: 1,
  },
  buttonSecondary: {
    backgroundColor: UI.fill,
  },
  buttonText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 15.5,
    color: UI.ink,
  },
  toast: {
    width: "92%",
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 18,
    backgroundColor: UI.bg,
    shadowColor: "#111114",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 10,
  },
  toastIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  toastText: {
    flex: 1,
    marginStart: 12,
  },
  toastTitle: {
    fontFamily: "Tajawal-Bold",
    fontSize: 15,
    color: UI.ink,
    textAlign: "left",
  },
  toastBody: {
    marginTop: 1,
    fontFamily: "Tajawal-Regular",
    fontSize: 13,
    color: UI.muted,
    textAlign: "left",
  },
});
