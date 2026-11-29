import { Pressable, Text, View, ActivityIndicator, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { UI } from "../styles/ui";
import { useLanguage } from "../context/LanguageContext";

export default function AuthButton({
  title,
  onPress,
  loading,
  style,
  variant = "primary",
  showArrow = true,
}) {
  const { isRTL } = useLanguage();
  const secondary = variant === "secondary";

  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondary,
        pressed && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={secondary ? UI.ink : UI.bg} />
      ) : (
        <View style={styles.row}>
          <Text style={[styles.text, secondary && styles.textSecondary]}>{title}</Text>
          {showArrow && !secondary ? (
            <View style={styles.arrow}>
              <Ionicons
                name={isRTL ? "arrow-back" : "arrow-forward"}
                size={16}
                color={UI.ink}
              />
            </View>
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 56,
    borderRadius: 18,
    backgroundColor: UI.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  secondary: {
    backgroundColor: UI.fill,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  text: {
    color: UI.bg,
    fontSize: 17,
    fontFamily: "Tajawal-Bold",
  },
  textSecondary: {
    color: UI.ink,
  },
  arrow: {
    marginStart: 10,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
  },
});
