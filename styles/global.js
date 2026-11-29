// LEGACY: new and redesigned screens use the Tapy design system in src/design (useDesign, type, space…).
// Kept unchanged so screens not yet redesigned look the same. Delete once nothing imports it.
export const GlobalColors = {
  lightGrey: "#bebebe",
  mediumGrey: "#777676",
  darkGrey: "#2e2e2e",
  success: "#4CAF50",
  warning: "#FF9800",
  primary: "#1c232f", // Main green
  secondary: "#388E3C", // Darker green
  accent: "#81C784", // Lighter green
  error: "#f44336", // Keep red for errors
  background: "rgba(255, 255, 255, 0.9)", // Light cozy green background
  cardBackground: "rgba(255, 255, 255, 0.9)",
  error100: "#ffebee",
  error200: "#ef5350",
  surface: "#FFFFFF",
};

export const GlobalStyles = {
  largeTitle: {
    fontSize: 40,
    fontFamily: "Tajawal-Bold",
    color: GlobalColors.primary,
  },
  mediumTitle: {
    fontSize: 22,
    fontFamily: "Tajawal-Medium",
    color: GlobalColors.secondary,
  },
  smallTitle: {
    fontSize: 18,
    fontFamily: "Tajawal-Regular",
    color: GlobalColors.primary,
  },
  errorContainer: {
    borderWidth: 2,
    borderRadius: 5,
    borderColor: GlobalColors.error,
    backgroundColor: GlobalColors.error100,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginHorizontal: 25,
  },
  errorText: {
    fontSize: 16,
    fontFamily: "Tajawal-Regular",
    color: GlobalColors.error200,
  },
};
