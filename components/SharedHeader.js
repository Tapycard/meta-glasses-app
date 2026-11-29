import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  StatusBar,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useTheme } from "../context/ThemeContext";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LogoSvg } from "./logo-component";
import { useLanguage } from "../context/LanguageContext";
import { UI } from "../styles/ui";

export const SharedHeader = ({
  title,
  rightIcon,
  onRightPress,
  extraRightIcon,
  onExtraRightPress,
  thirdRightIcon,
  onThirdRightPress,
  showBackButton,
  onBackPress,
  style,
  isMainTab = true,
  rightIcons,
  language,
  onLanguageChange,
  languageStrings,
  disableSafeArea = false,
}) => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isRTL } = useLanguage();

  // The app uses a light design throughout, regardless of the phone's dark mode
  const dark = false;
  const ink = dark ? "#FFFFFF" : UI.ink;
  const buttonBg = dark ? "rgba(255, 255, 255, 0.1)" : UI.fill;

  const IconButton = ({ icon, onPress }) => (
    <TouchableOpacity
      style={[styles.iconButton, { backgroundColor: buttonBg }]}
      onPress={onPress}
    >
      <MaterialIcons name={icon} size={21} color={ink} />
    </TouchableOpacity>
  );

  return (
    <View
      style={[
        styles.headerContainer,
        { backgroundColor: dark ? theme.colors.card : UI.bg },
        style,
        { paddingTop: disableSafeArea ? 0 : insets.top },
      ]}
    >
      <StatusBar
        barStyle={dark ? "light-content" : "dark-content"}
        backgroundColor="transparent"
        translucent
      />
      <View style={styles.headerContent}>
        <View style={styles.leftSection}>
          {showBackButton && (
            <IconButton
              icon={isRTL ? "arrow-forward" : "arrow-back"}
              onPress={onBackPress}
            />
          )}
          <View style={[styles.titleSection, showBackButton && styles.titleWithBack]}>
            {isMainTab ? (
              <>
                <LogoSvg width={64} height={27} color={ink} />
                {title ? (
                  <Text style={[styles.title, { color: ink }]} numberOfLines={1}>
                    {title}
                  </Text>
                ) : null}
              </>
            ) : (
              <LogoSvg width={70} height={30} color={ink} />
            )}
          </View>
        </View>

        {/* Center Section - Language Selector */}
        {language && onLanguageChange && languageStrings && (
          <View style={[styles.languageSelector, { backgroundColor: buttonBg }]}>
            {["en", "ar"].map((code) => {
              const active = language === code;
              return (
                <TouchableOpacity
                  key={code}
                  style={[styles.languageButton, active && styles.languageButtonActive]}
                  onPress={() => onLanguageChange(code)}
                >
                  <Text
                    style={[
                      styles.languageText,
                      { color: active ? UI.ink : UI.faint },
                    ]}
                    numberOfLines={1}
                  >
                    {code.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Right Section */}
        <View style={styles.rightSection}>
          {thirdRightIcon && (
            <IconButton icon={thirdRightIcon} onPress={onThirdRightPress} />
          )}
          {rightIcons &&
            rightIcons.map((item, index) => (
              <IconButton key={index} icon={item.icon} onPress={item.onPress} />
            ))}
          {extraRightIcon && (
            <IconButton icon={extraRightIcon} onPress={onExtraRightPress} />
          )}
          {rightIcon && <IconButton icon={rightIcon} onPress={onRightPress} />}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  headerContainer: {
    width: "100%",
    borderBottomWidth: 1,
    borderBottomColor: UI.line,
  },
  headerContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    height: 72,
  },
  leftSection: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  titleSection: {
    flexShrink: 1,
    justifyContent: "center",
  },
  titleWithBack: {
    marginStart: 12,
  },
  title: {
    marginTop: -2,
    fontSize: 22,
    fontFamily: "Tajawal-Bold",
    textAlign: "left",
    includeFontPadding: false,
    lineHeight: Platform.OS === "ios" ? 28 : 26,
  },
  languageSelector: {
    flexDirection: "row",
    padding: 3,
    borderRadius: 999,
    marginHorizontal: 6,
  },
  languageButton: {
    minWidth: 34,
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  languageButtonActive: {
    backgroundColor: UI.bg,
  },
  languageText: {
    fontSize: 12,
    fontFamily: "Tajawal-Bold",
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  rightSection: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
  },
});
