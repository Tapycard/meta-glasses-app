import { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { UI } from "../styles/ui";

// Labelled input with a leading icon, focus state and optional show/hide password toggle
export default function AuthField({
  label,
  icon,
  errorText,
  secureTextEntry,
  ltr,
  ...inputProps
}) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(!!secureTextEntry);

  const iconColor = errorText ? UI.danger : focused ? UI.ink : UI.faint;

  return (
    <View style={styles.wrapper}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View
        style={[
          styles.field,
          focused && styles.fieldFocused,
          errorText && styles.fieldError,
        ]}
      >
        {icon ? (
          <Ionicons name={icon} size={19} color={iconColor} style={styles.icon} />
        ) : null}
        <TextInput
          {...inputProps}
          secureTextEntry={hidden}
          style={[styles.input, ltr && styles.inputLtr]}
          placeholderTextColor={UI.faint}
          selectionColor={UI.ink}
          autoCapitalize={inputProps.autoCapitalize ?? "none"}
          onFocus={(e) => {
            setFocused(true);
            inputProps.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            inputProps.onBlur?.(e);
          }}
        />
        {secureTextEntry ? (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={10}>
            <Ionicons
              name={hidden ? "eye-off-outline" : "eye-outline"}
              size={19}
              color={UI.muted}
            />
          </Pressable>
        ) : null}
      </View>
      {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: "100%",
    marginBottom: 14,
  },
  label: {
    fontFamily: "Tajawal-Medium",
    fontSize: 13,
    color: UI.muted,
    marginBottom: 6,
    textAlign: "left",
  },
  field: {
    flexDirection: "row",
    alignItems: "center",
    height: 54,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: UI.fill,
    backgroundColor: UI.fill,
    paddingHorizontal: 16,
  },
  fieldFocused: {
    borderColor: UI.ink,
    backgroundColor: UI.bg,
  },
  fieldError: {
    borderColor: UI.danger,
    backgroundColor: UI.bg,
  },
  icon: {
    marginEnd: 10,
  },
  input: {
    flex: 1,
    height: "100%",
    fontFamily: "Tajawal-Medium",
    fontSize: 16,
    color: UI.ink,
    textAlign: "left",
  },
  // Emails, usernames, passwords and IMEIs are always typed left-to-right, even in Arabic
  inputLtr: {
    writingDirection: "ltr",
  },
  errorText: {
    marginTop: 6,
    marginStart: 4,
    fontFamily: "Tajawal-Regular",
    fontSize: 12,
    lineHeight: 16,
    color: UI.danger,
    textAlign: "left",
  },
});
