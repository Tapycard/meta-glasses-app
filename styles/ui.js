// LEGACY: new and redesigned screens use the Tapy design system in src/design (useDesign, type, space…).
// Kept unchanged so screens not yet redesigned look the same. Delete once nothing imports it.
// Light & minimal design tokens shared by the auth screens, Home, header and tab bar
export const UI = {
  ink: "#111114", // brand black (matches the tapy logo)
  inkSoft: "#2A2B31",
  muted: "#6B7280",
  faint: "#A1A5AE",
  line: "#ECEDF0",
  fill: "#F4F5F7",
  bg: "#FFFFFF",
  canvas: "#F7F8FA",
  success: "#16A34A",
  successSoft: "#E8F7EE",
  danger: "#DC2626",
  dangerSoft: "#FDECEC",
  warning: "#D97706",
  care: "#0E9384", // calm medical teal accent
  careSoft: "#E6F6F4",
};

// Soft color-coding for function categories (icon color + tile background)
export const CATEGORY_COLORS = {
  safety: { fg: "#D92D20", bg: "#FEF1F0" },
  health: { fg: "#0E9384", bg: "#E6F6F4" },
  reminders: { fg: "#4F46E5", bg: "#EEF0FF" },
  calls: { fg: "#1570EF", bg: "#EBF3FF" },
  device: { fg: "#475467", bg: "#F2F4F7" },
};

export const SHADOW = {
  shadowColor: "#111114",
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.08,
  shadowRadius: 20,
  elevation: 8,
};

export const SHADOW_SM = {
  shadowColor: "#111114",
  shadowOffset: { width: 0, height: 3 },
  shadowOpacity: 0.1,
  shadowRadius: 8,
  elevation: 4,
};
