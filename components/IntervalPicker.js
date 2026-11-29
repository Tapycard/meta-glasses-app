import { useEffect, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Keyboard } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { UI } from "../styles/ui";

// Interval picker for the watch's upload / measurement intervals.
// The value is always a whole number of SECONDS (as a string, like the rest of FunctionsTab),
// which is what the backend expects. Range: 10 seconds to 18 hours.
// No long scroll list: quick presets, smart -/+ steps, and an h / min / s entry for exact values.

export const INTERVAL_MIN_SECONDS = 10;
export const INTERVAL_MAX_SECONDS = 18 * 3600;

const PRESETS = [10, 30, 60, 300, 900, 1800, 3600, 7200, 21600, 43200, 64800];

export function clampInterval(seconds) {
  return Math.min(INTERVAL_MAX_SECONDS, Math.max(INTERVAL_MIN_SECONDS, Math.round(seconds)));
}

export function isValidInterval(seconds) {
  const n = Number(seconds);
  return Number.isInteger(n) && n >= INTERVAL_MIN_SECONDS && n <= INTERVAL_MAX_SECONDS;
}

export function splitSeconds(total) {
  const n = Math.max(0, Math.round(Number(total) || 0));
  return { h: Math.floor(n / 3600), m: Math.floor((n % 3600) / 60), s: n % 60 };
}

// Step size grows with the value, so getting from 10 s to 18 h takes a few taps, not hundreds.
function stepFor(seconds, direction) {
  // When going down, use the step of the range just below so we land on round values.
  const v = direction < 0 ? seconds - 1 : seconds;
  if (v < 60) return 10; // 10 s steps up to 1 min
  if (v < 600) return 60; // 1 min steps up to 10 min
  if (v < 3600) return 300; // 5 min steps up to 1 h
  if (v < 6 * 3600) return 900; // 15 min steps up to 6 h
  return 1800; // 30 min steps up to 18 h
}

export function stepInterval(seconds, direction) {
  const current = clampInterval(Number(seconds) || INTERVAL_MIN_SECONDS);
  const step = stepFor(current, direction);
  // Snap to the step grid first (e.g. 7 min 20 s + -> 8 min), then move.
  const snapped = direction > 0 ? Math.floor(current / step) * step + step : Math.ceil(current / step) * step - step;
  return clampInterval(snapped);
}

export function formatInterval(seconds, t) {
  const { h, m, s } = splitSeconds(seconds);
  const parts = [];
  if (h) parts.push(`${h} ${t("functions.intervalPicker.hShort")}`);
  if (m) parts.push(`${m} ${t("functions.intervalPicker.mShort")}`);
  if (s || parts.length === 0) parts.push(`${s} ${t("functions.intervalPicker.sShort")}`);
  return parts.join(" ");
}

export function IntervalPicker({ value, onChange, t, isRTL }) {
  const seconds = Number(value) || 0;
  const valid = isValidInterval(seconds);
  const [fields, setFields] = useState(() => toFields(seconds));

  // Keep the h / min / s boxes in step when the value changes from a preset, a step or the server.
  useEffect(() => {
    if (fieldsToSeconds(fields) !== seconds) setFields(toFields(seconds));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds]);

  const setSeconds = (next) => onChange(String(next));

  const editField = (key, text) => {
    const clean = text.replace(/[^0-9]/g, "").slice(0, 2);
    const next = { ...fields, [key]: clean };
    setFields(next);
    onChange(String(fieldsToSeconds(next)));
  };

  const textAlign = isRTL ? "right" : "left";

  return (
    <View style={styles.wrap}>
      {/* Current value with smart - / + */}
      <View style={[styles.summary, !valid && seconds > 0 && styles.summaryInvalid]}>
        <TouchableOpacity
          style={styles.stepButton}
          onPress={() => setSeconds(stepInterval(seconds, -1))}
          disabled={seconds <= INTERVAL_MIN_SECONDS}
          accessibilityRole="button"
          accessibilityLabel={t("functions.intervalPicker.decrease")}
          hitSlop={8}
        >
          <Ionicons name="remove" size={22} color={seconds <= INTERVAL_MIN_SECONDS ? UI.faint : UI.ink} />
        </TouchableOpacity>
        <View style={styles.summaryText} accessibilityLiveRegion="polite">
          <Text style={styles.every}>{t("functions.intervalPicker.every")}</Text>
          <Text style={styles.value}>{seconds > 0 ? formatInterval(seconds, t) : "—"}</Text>
        </View>
        <TouchableOpacity
          style={styles.stepButton}
          onPress={() => setSeconds(stepInterval(seconds, 1))}
          disabled={seconds >= INTERVAL_MAX_SECONDS}
          accessibilityRole="button"
          accessibilityLabel={t("functions.intervalPicker.increase")}
          hitSlop={8}
        >
          <Ionicons name="add" size={22} color={seconds >= INTERVAL_MAX_SECONDS ? UI.faint : UI.ink} />
        </TouchableOpacity>
      </View>

      {/* Quick choices */}
      <Text style={[styles.label, { textAlign }]}>{t("functions.intervalPicker.quick")}</Text>
      <View style={styles.chips}>
        {PRESETS.map((p) => {
          const active = p === seconds;
          return (
            <TouchableOpacity
              key={p}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                Keyboard.dismiss();
                setSeconds(p);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{formatInterval(p, t)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Exact value */}
      <Text style={[styles.label, { textAlign }]}>{t("functions.intervalPicker.custom")}</Text>
      <View style={styles.fields}>
        {[
          ["h", t("functions.intervalPicker.hours")],
          ["m", t("functions.intervalPicker.minutes")],
          ["s", t("functions.intervalPicker.seconds")],
        ].map(([key, label]) => (
          <View key={key} style={styles.field}>
            <TextInput
              style={styles.fieldInput}
              value={fields[key]}
              onChangeText={(text) => editField(key, text)}
              keyboardType="number-pad"
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
              placeholder="0"
              placeholderTextColor={UI.faint}
              maxLength={2}
              selectTextOnFocus
              accessibilityLabel={label}
            />
            <Text style={styles.fieldLabel}>{label}</Text>
          </View>
        ))}
      </View>

      <Text style={[styles.help, { textAlign }, !valid && seconds > 0 && { color: UI.danger }]}>
        {t("functions.intervalPicker.range")}
      </Text>
    </View>
  );
}

function toFields(seconds) {
  if (!seconds) return { h: "", m: "", s: "" };
  const { h, m, s } = splitSeconds(seconds);
  return { h: h ? String(h) : "", m: m ? String(m) : "", s: s ? String(s) : "" };
}

function fieldsToSeconds(f) {
  return (parseInt(f.h, 10) || 0) * 3600 + (parseInt(f.m, 10) || 0) * 60 + (parseInt(f.s, 10) || 0);
}

const styles = StyleSheet.create({
  wrap: { width: "100%" },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: UI.careSoft,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderWidth: 1.5,
    borderColor: UI.careSoft,
  },
  summaryInvalid: { borderColor: UI.danger, backgroundColor: UI.dangerSoft },
  stepButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: UI.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryText: { flex: 1, alignItems: "center" },
  every: { fontFamily: "Tajawal-Regular", fontSize: 13, color: UI.muted },
  value: { fontFamily: "Tajawal-Bold", fontSize: 24, color: UI.ink, marginTop: 2 },
  label: { fontFamily: "Tajawal-Bold", fontSize: 13, color: UI.inkSoft, marginTop: 16, marginBottom: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: UI.fill,
    borderWidth: 1,
    borderColor: UI.line,
  },
  chipActive: { backgroundColor: UI.care, borderColor: UI.care },
  chipText: { fontFamily: "Tajawal-Medium", fontSize: 13.5, color: UI.inkSoft },
  chipTextActive: { color: UI.bg },
  fields: { flexDirection: "row", gap: 10 },
  field: { flex: 1, alignItems: "center" },
  fieldInput: {
    width: "100%",
    height: 52,
    borderRadius: 14,
    backgroundColor: UI.fill,
    textAlign: "center",
    fontFamily: "Tajawal-Bold",
    fontSize: 20,
    color: UI.ink,
  },
  fieldLabel: { fontFamily: "Tajawal-Regular", fontSize: 12, color: UI.muted, marginTop: 4 },
  help: { fontFamily: "Tajawal-Regular", fontSize: 12.5, color: UI.muted, marginTop: 10 },
});
