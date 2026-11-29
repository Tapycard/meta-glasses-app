// Tapy palette. The Tapy logo is black and white only, so the product is MONOCHROME:
//  - ink: tints of the logo black (#111114) mixed with white. Every grey in the app comes from here.
//  - status: green / amber / red, used ONLY to show a state (ok, warning, SOS / fall / offline / error),
//    never as decoration. Each has a light-mode and a dark-mode value, both checked for WCAG AA
//    (see contrast.test.ts).
// No other hues. Never add a colour here without updating DESIGN_SYSTEM.md.

export const ink = {
  0: '#FFFFFF',
  25: '#FAFAFA',
  50: '#F7F7F7',
  100: '#F0F0F0',
  150: '#E8E8E9',
  200: '#E0E0E0',
  300: '#CBCBCB',
  400: '#A5A5A6',
  500: '#7C7C7E',
  600: '#5D5D5F',
  700: '#434345',
  800: '#303033',
  900: '#222224',
  950: '#111114', // the logo black
} as const;

export const status = {
  light: {
    success: '#166534',
    warning: '#92400E',
    danger: '#B91C1C',
  },
  dark: {
    success: '#4ADE80',
    warning: '#FBBF24',
    danger: '#FCA5A5',
  },
} as const;

// rgba() from a #RRGGBB colour, for hairlines, soft fills, overlays and glows.
export function alpha(hex: string, opacity: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, opacity))})`;
}
