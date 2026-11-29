import { createContext, useContext, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import { GlobalColors } from "../styles/global";
import { darkTheme as designDark, lightTheme as designLight } from "../src/design/theme.ts";

// One theme context for the whole app.
//  - `design`: the new Tapy design system (src/design). New and redesigned screens use it via
//    useDesign() from src/design.
//  - `theme`: the OLD shape ({ dark, colors }) kept unchanged so screens that still use it keep working
//    while they are moved over. Remove once nothing reads it.
// Light is the default; "system" follows the phone. (app.json still sets userInterfaceStyle "light",
// so the phone always reports light until we switch that to "automatic" with the dark screens.)

export const ThemeContext = createContext();

const legacyLight = {
  dark: false,
  colors: {
    background: GlobalColors.background,
    surface: "#FFFFFF",
    primary: GlobalColors.primary,
    text: GlobalColors.darkGrey,
    textSecondary: GlobalColors.mediumGrey,
    card: "white",
    border: GlobalColors.lightGrey,
  },
};

const legacyDark = {
  dark: true,
  colors: {
    background: "#121212",
    surface: "#1E1E1E",
    primary: GlobalColors.primary,
    text: "#FFFFFF",
    textSecondary: "#AAAAAA",
    card: "#242424",
    border: "#333333",
  },
};

export const ThemeProvider = ({ children }) => {
  const systemColorScheme = useColorScheme();
  // "system" | "light" | "dark"
  const [preference, setPreference] = useState("system");
  const isDarkMode = preference === "system" ? systemColorScheme === "dark" : preference === "dark";

  const value = useMemo(
    () => ({
      theme: isDarkMode ? legacyDark : legacyLight,
      design: isDarkMode ? designDark : designLight,
      isDarkMode,
      preference,
      setPreference,
      toggleTheme: () => setPreference(isDarkMode ? "light" : "dark"),
    }),
    [isDarkMode, preference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context.theme;
};

export const useThemeToggle = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useThemeToggle must be used within a ThemeProvider");
  }
  return {
    isDarkMode: context.isDarkMode,
    toggleTheme: context.toggleTheme,
    preference: context.preference,
    setPreference: context.setPreference,
  };
};
