import { useMemo, useState } from "react";
import { View, Text, TextInput, ScrollView, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { UI, CATEGORY_COLORS } from "../styles/ui";
import { FadeInView, PressableScale, PulseRing, MOTION } from "./motion";
import { useLanguage } from "../context/LanguageContext";

// Which category each watch command belongs to
export const CATEGORY_OF = {
  sos_number_config: "safety",
  central: "safety",
  sos_sms_alert_switch: "safety",
  fall_detection: "safety",
  fall_sensitivity: "safety",
  detach_alert_switch: "safety",
  location: "safety",
  find: "safety",

  set_heart_rate_interval: "health",
  set_temperature_frequency: "health",
  set_blood_pressure_frequency: "health",
  set_oxygen_frequency: "health",
  step_counting_switch: "health",
  flip: "health",

  medication_alarm: "reminders",
  wakeup_alarm: "reminders",
  sleep_alarm: "reminders",
  sedentary_alarm: "reminders",
  drink_remind_alarm: "reminders",
  reminder: "reminders",

  set_phone_book: "calls",
  auto_answer_switch: "calls",
  stranger_call_switch: "calls",
  dev_message_switch: "calls",
  lowbat_sms_config: "calls",
  silent_mode_schedule: "calls",

  upload_interval_config: "device",
  power: "device",
  poweroff: "device",
  factory: "device",
};

// Switch-style commands are applied instantly from their page
export const TOGGLE_COMMANDS = new Set([
  "auto_answer_switch",
  "fall_detection",
  "stranger_call_switch",
  "dev_message_switch",
  "detach_alert_switch",
  "lowbat_sms_config",
  "sos_sms_alert_switch",
  "step_counting_switch",
  "drink_remind_alarm",
  "sedentary_alarm",
  "power",
]);

// One-off commands with no settings to edit
export const ACTION_COMMANDS = new Set(["location", "find", "poweroff", "factory"]);

export const CATEGORY_ORDER = ["safety", "health", "reminders", "calls", "device"];
export const CATEGORY_ICON = {
  safety: "shield-checkmark",
  health: "pulse",
  reminders: "alarm",
  calls: "call",
  device: "watch",
};

const typeOf = (code) =>
  TOGGLE_COMMANDS.has(code) ? "toggle" : ACTION_COMMANDS.has(code) ? "action" : "settings";

export default function FunctionGrid({ items, renderIcon, onSelect, disabled, t, deviceImei }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");

  const categorized = useMemo(
    () => items.map((item) => ({ ...item, category: CATEGORY_OF[item.commandCode] || "device" })),
    [items]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return categorized.filter(
      (item) =>
        (category === "all" || item.category === category) &&
        (!q || item.title?.toLowerCase().includes(q))
    );
  }, [categorized, category, query]);

  const sections = CATEGORY_ORDER.map((key) => ({
    key,
    items: filtered.filter((item) => item.category === key),
  })).filter((s) => s.items.length > 0);

  const maskedImei = deviceImei ? `•••• ${String(deviceImei).slice(-4)}` : "—";
  let tileIndex = 0;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Connected watch */}
      <FadeInView style={styles.watchStrip}>
        <View style={styles.watchIcon}>
          <Ionicons name="watch" size={20} color={UI.bg} />
          <View style={styles.watchDotWrap}>
            <PulseRing size={10} color={deviceImei ? UI.success : UI.faint} active={!!deviceImei} />
            <View style={[styles.watchDot, { backgroundColor: deviceImei ? UI.success : UI.faint }]} />
          </View>
        </View>
        <View style={styles.watchText}>
          <Text style={styles.watchLabel}>{t("functions.configuring")}</Text>
          <Text style={styles.watchValue}>IMEI {maskedImei}</Text>
        </View>
        <View style={styles.countPill}>
          <Text style={styles.countText}>{categorized.length}</Text>
        </View>
      </FadeInView>

      {/* Search */}
      <FadeInView delay={60} style={styles.search}>
        <Ionicons name="search-outline" size={18} color={UI.faint} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t("functions.searchPlaceholder")}
          placeholderTextColor={UI.faint}
          style={styles.searchInput}
          selectionColor={UI.ink}
          returnKeyType="search"
        />
        {query ? (
          <Pressable onPress={() => setQuery("")} hitSlop={10}>
            <Ionicons name="close-circle" size={18} color={UI.faint} />
          </Pressable>
        ) : null}
      </FadeInView>

      {/* Category chips */}
      <FadeInView delay={100}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
        >
          {["all", ...CATEGORY_ORDER].map((key) => {
            const active = category === key;
            const tone = key === "all" ? { fg: UI.ink } : CATEGORY_COLORS[key];
            return (
              <PressableScale
                key={key}
                onPress={() => setCategory(key)}
                style={[styles.chip, active && { backgroundColor: tone.fg, borderColor: tone.fg }]}
              >
                <Ionicons
                  name={key === "all" ? "apps" : CATEGORY_ICON[key]}
                  size={14}
                  color={active ? UI.bg : tone.fg}
                />
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {t(`functions.category.${key}`)}
                </Text>
              </PressableScale>
            );
          })}
        </ScrollView>
      </FadeInView>

      {sections.length === 0 ? (
        <FadeInView style={styles.empty}>
          <Ionicons name="search" size={28} color={UI.faint} />
          <Text style={styles.emptyText}>{t("functions.noResults")}</Text>
        </FadeInView>
      ) : (
        sections.map((section, sIdx) => {
          const colors = CATEGORY_COLORS[section.key];
          return (
            <FadeInView
              key={`${section.key}-${category}-${query ? "q" : ""}`}
              delay={140 + sIdx * 70}
              style={styles.card}
            >
              <View style={styles.cardHeader}>
                <View style={[styles.cardIcon, { backgroundColor: colors.bg }]}>
                  <Ionicons name={CATEGORY_ICON[section.key]} size={16} color={colors.fg} />
                </View>
                <Text style={styles.cardTitle}>{t(`functions.category.${section.key}`)}</Text>
                <Text style={styles.cardCount}>{section.items.length}</Text>
              </View>

              <View style={styles.grid}>
                {section.items.map((item) => {
                  const delay = 200 + Math.min(tileIndex++, 16) * 35;
                  return (
                    <FadeInView
                      key={item.commandCode || item.title}
                      delay={delay}
                      offset={8}
                      style={styles.cell}
                    >
                      <PressableScale
                        disabled={disabled}
                        onPress={() => onSelect(item)}
                        style={styles.tile}
                        accessibilityRole="button"
                        accessibilityLabel={item.title}
                      >
                        <View style={[styles.tileIcon, { backgroundColor: colors.bg }]}>
                          {renderIcon(item, 22, colors.fg)}
                          {TOGGLE_COMMANDS.has(item.commandCode) ? (
                            <View style={[styles.tileBadge, { backgroundColor: colors.fg }]}>
                              <Ionicons name="flash" size={8} color={UI.bg} />
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.tileTitle} numberOfLines={2}>
                          {item.title}
                        </Text>
                      </PressableScale>
                    </FadeInView>
                  );
                })}
              </View>
            </FadeInView>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: UI.canvas,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 130,
  },
  watchStrip: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 18,
    backgroundColor: UI.bg,
    borderWidth: 1,
    borderColor: UI.line,
  },
  watchIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: UI.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  watchDotWrap: {
    position: "absolute",
    top: -2,
    end: -2,
    width: 12,
    height: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  watchDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: UI.bg,
  },
  watchText: {
    flex: 1,
    marginStart: 12,
  },
  watchLabel: {
    fontFamily: "Tajawal-Medium",
    fontSize: 12,
    color: UI.muted,
    textAlign: "left",
  },
  watchValue: {
    fontFamily: "Tajawal-Bold",
    fontSize: 15,
    color: UI.ink,
    textAlign: "left",
  },
  countPill: {
    minWidth: 36,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: UI.careSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  countText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 13,
    color: UI.care,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    marginTop: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: UI.bg,
    borderWidth: 1,
    borderColor: UI.line,
  },
  searchInput: {
    flex: 1,
    height: "100%",
    marginHorizontal: 8,
    fontFamily: "Tajawal-Medium",
    fontSize: 15,
    color: UI.ink,
    textAlign: "left",
  },
  chips: {
    paddingTop: 12,
    paddingBottom: 4,
    gap: 8,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: UI.bg,
    borderWidth: 1,
    borderColor: UI.line,
  },
  chipText: {
    fontFamily: "Tajawal-Bold",
    fontSize: 13,
    color: UI.inkSoft,
  },
  chipTextActive: {
    color: UI.bg,
  },
  card: {
    marginTop: 14,
    padding: 12,
    paddingTop: 14,
    borderRadius: 22,
    backgroundColor: UI.bg,
    borderWidth: 1,
    borderColor: UI.line,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  cardIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    flex: 1,
    marginStart: 10,
    fontFamily: "Tajawal-Bold",
    fontSize: 15,
    color: UI.ink,
    textAlign: "left",
  },
  cardCount: {
    fontFamily: "Tajawal-Bold",
    fontSize: 12,
    color: UI.faint,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  cell: {
    width: "33.333%",
    padding: 4,
  },
  tile: {
    height: 112,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    borderRadius: 16,
    backgroundColor: UI.canvas,
    borderWidth: 1,
    borderColor: UI.line,
  },
  tileIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  tileBadge: {
    position: "absolute",
    bottom: -3,
    end: -3,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: UI.canvas,
    alignItems: "center",
    justifyContent: "center",
  },
  tileTitle: {
    height: 30,
    marginTop: 8,
    fontFamily: "Tajawal-Bold",
    fontSize: 12,
    lineHeight: 15,
    color: UI.ink,
    textAlign: "center",
    textAlignVertical: "center",
  },
  empty: {
    alignItems: "center",
    paddingVertical: 48,
  },
  emptyText: {
    marginTop: 8,
    fontFamily: "Tajawal-Medium",
    fontSize: 14,
    color: UI.muted,
  },
});
