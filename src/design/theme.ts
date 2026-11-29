// Semantic colours for light (default) and dark. Screens use THESE names, never raw hex.
// Built only from palette.ts (ink tints + status colours).
import { alpha, ink, status } from './palette.ts';

export type Theme = {
  dark: boolean;
  color: {
    // Surfaces, back to front.
    canvas: string; // screen background
    surface: string; // cards
    surfaceRaised: string; // cards on cards, sheets
    surfaceSunken: string; // inputs, segmented-control track, skeleton base
    glass: string; // frosted panels over video / maps
    overlay: string; // behind sheets and dialogs

    // Text and icons.
    text: string;
    textSecondary: string;
    textTertiary: string; // hints, placeholders (still AA for 13 pt+ captions on surface)
    textOnPrimary: string;

    // Lines.
    hairline: string; // 1 px separators, card edges
    border: string; // decorative outlines (cards, chips)
    borderStrong: string; // outlines that identify a control (inputs, toggle off): >= 3:1, WCAG 1.4.11
    highlight: string; // 1 px inner top highlight on cards (depth without borders)

    // Actions. Monochrome: the primary button is ink on light, white on dark.
    primary: string;
    primaryPressed: string;
    secondary: string; // secondary button fill
    secondaryPressed: string;
    focus: string; // focus ring

    // Status (state only, never decoration).
    success: string;
    successSoft: string;
    warning: string;
    warningSoft: string;
    danger: string;
    dangerSoft: string;
    neutral: string; // "unknown" status: neither good nor alarming
    neutralSoft: string;

    shadow: string;
    skeleton: string;
    skeletonShine: string; // translucent highlight swept over the skeleton
  };
  // Elevation: soft shadows from the ink (light); on dark, depth comes from lighter surfaces instead.
  elevation: {
    none: object;
    low: object;
    mid: object;
    high: object;
  };
};

const shadow = (y: number, blur: number, opacity: number, androidElevation: number) => ({
  shadowColor: ink[950],
  shadowOffset: { width: 0, height: y },
  shadowOpacity: opacity,
  shadowRadius: blur,
  elevation: androidElevation,
});

export const lightTheme: Theme = {
  dark: false,
  color: {
    canvas: ink[50],
    surface: ink[0],
    surfaceRaised: ink[0],
    surfaceSunken: ink[100],
    glass: alpha(ink[0], 0.78),
    overlay: alpha(ink[950], 0.45),

    text: ink[950],
    textSecondary: ink[700],
    textTertiary: ink[600],
    textOnPrimary: ink[0],

    hairline: alpha(ink[950], 0.07),
    border: alpha(ink[950], 0.14),
    borderStrong: ink[500],
    highlight: alpha(ink[0], 0.9),

    primary: ink[950],
    primaryPressed: ink[800],
    secondary: ink[100],
    secondaryPressed: ink[150],
    focus: ink[950],

    success: status.light.success,
    successSoft: alpha(status.light.success, 0.1),
    warning: status.light.warning,
    warningSoft: alpha(status.light.warning, 0.1),
    danger: status.light.danger,
    dangerSoft: alpha(status.light.danger, 0.09),
    neutral: ink[600],
    neutralSoft: ink[100],

    shadow: ink[950],
    skeleton: ink[100],
    skeletonShine: alpha(ink[0], 0.7),
  },
  elevation: {
    none: {},
    low: shadow(2, 6, 0.06, 2),
    mid: shadow(8, 20, 0.08, 6),
    high: shadow(16, 32, 0.14, 12),
  },
};

export const darkTheme: Theme = {
  dark: true,
  color: {
    canvas: ink[950],
    surface: ink[900],
    surfaceRaised: ink[800],
    surfaceSunken: alpha(ink[0], 0.06),
    glass: alpha(ink[950], 0.72),
    overlay: alpha('#000000', 0.6),

    text: ink[0],
    textSecondary: ink[300],
    textTertiary: ink[400],
    textOnPrimary: ink[950],

    hairline: alpha(ink[0], 0.08),
    border: alpha(ink[0], 0.16),
    borderStrong: ink[500],
    highlight: alpha(ink[0], 0.06),

    primary: ink[0],
    primaryPressed: ink[200],
    secondary: alpha(ink[0], 0.1),
    secondaryPressed: alpha(ink[0], 0.16),
    focus: ink[0],

    success: status.dark.success,
    successSoft: alpha(status.dark.success, 0.14),
    warning: status.dark.warning,
    warningSoft: alpha(status.dark.warning, 0.14),
    danger: status.dark.danger,
    dangerSoft: alpha(status.dark.danger, 0.14),
    neutral: ink[300],
    neutralSoft: alpha(ink[0], 0.08),

    shadow: '#000000',
    skeleton: ink[800],
    skeletonShine: alpha(ink[0], 0.06),
  },
  elevation: {
    none: {},
    low: shadow(2, 6, 0.3, 2),
    mid: shadow(8, 20, 0.4, 6),
    high: shadow(16, 32, 0.5, 12),
  },
};
