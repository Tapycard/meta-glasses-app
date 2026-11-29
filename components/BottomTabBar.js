import { View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { UI, SHADOW } from "../styles/ui";
import { useLanguage } from "../context/LanguageContext";
import { darkTheme } from "../src/design/theme.ts";

// Icon + label for each tab route
const TAB_CONFIG = {
  HomeTab: { icon: "home", label: "tabs.home" },
  GlassesTab: { icon: "glasses", label: "tabs.glasses" },
  FunctionsTab: { icon: "grid", label: "tabs.functions" },
  ActivityTab: { icon: "walk", label: "tabs.activity" },
  GeofenceTab: { icon: "location", label: "tabs.geofence" },
  HealthTab: { icon: "heart", label: "tabs.health" },
};

export default function BottomTabBar({ state, navigation, descriptors }) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();

  // Screens can hide the bar (e.g. while a full-page detail view is open)
  const focusedOptions = descriptors?.[state.routes[state.index].key]?.options;
  // The Glasses section is dark (like Meta's own app): the bar follows it there.
  const dark = state.routes[state.index].name === "GlassesTab";
  const c = dark ? DARK_BAR : null;
  if (focusedOptions?.tabBarStyle?.display === "none") {
    return null;
  }

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: Math.max(insets.bottom, 12) }]}
    >
      <View style={[styles.bar, c && { backgroundColor: c.bar, borderColor: c.border }]}>
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const config = TAB_CONFIG[route.name] || { icon: "ellipse", label: route.name };

          const onPress = () => {
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) {
              Haptics.selectionAsync().catch(() => {});
              navigation.navigate(route.name, route.params);
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              onLongPress={() => navigation.emit({ type: "tabLongPress", target: route.key })}
              style={styles.item}
              accessibilityRole="button"
              accessibilityState={focused ? { selected: true } : {}}
              accessibilityLabel={t(config.label)}
            >
              <View style={[styles.iconWrap, focused && styles.iconWrapActive, focused && c && { backgroundColor: c.activeBg }]}>
                <Ionicons
                  name={focused ? config.icon : `${config.icon}-outline`}
                  size={21}
                  color={focused ? (c ? c.activeFg : UI.bg) : c ? c.idle : UI.faint}
                />
              </View>
              <Text
                style={[styles.label, focused && styles.labelActive, c && { color: focused ? c.activeLabel : c.idle }]}
                numberOfLines={1}
              >
                {t(config.label)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// Dark bar colours from the design tokens (ink scale).
const DARK_BAR = {
  bar: darkTheme.color.surfaceRaised,
  border: darkTheme.color.hairline,
  activeBg: darkTheme.color.primary,
  activeFg: darkTheme.color.textOnPrimary,
  activeLabel: darkTheme.color.text,
  idle: darkTheme.color.textTertiary,
};

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 16,
    right: 16,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    height: 70,
    paddingHorizontal: 6,
    borderRadius: 26,
    backgroundColor: UI.bg,
    borderWidth: 1,
    borderColor: UI.line,
    ...SHADOW,
  },
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  iconWrap: {
    width: 52,
    height: 32,
    borderRadius: 16,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  iconWrapActive: {
    backgroundColor: UI.ink,
    borderRadius: 16,
  },
  label: {
    marginTop: 3,
    fontFamily: "Tajawal-Medium",
    fontSize: 11,
    color: UI.faint,
  },
  labelActive: {
    fontFamily: "Tajawal-Bold",
    color: UI.ink,
  },
});
