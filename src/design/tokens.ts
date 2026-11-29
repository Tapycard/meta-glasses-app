// Tapy design tokens that do not change between light and dark: type, spacing, radii, sizes, motion.
// Colours that DO change live in theme.ts. Documented in DESIGN_SYSTEM.md.

// --- Type: Tajawal (Latin + Arabic). Arabic needs generous line height, so ~1.4-1.5x everywhere.
// Smallest size is 13: the people using this app are often older.
export const font = {
  regular: 'Tajawal-Regular',
  medium: 'Tajawal-Medium',
  bold: 'Tajawal-Bold',
} as const;

export const type = {
  display: { fontFamily: font.bold, fontSize: 34, lineHeight: 44, letterSpacing: -0.4 },
  title: { fontFamily: font.bold, fontSize: 26, lineHeight: 34, letterSpacing: -0.2 },
  headline: { fontFamily: font.bold, fontSize: 20, lineHeight: 28 },
  body: { fontFamily: font.medium, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: font.bold, fontSize: 16, lineHeight: 24 },
  callout: { fontFamily: font.medium, fontSize: 14.5, lineHeight: 21 },
  caption: { fontFamily: font.medium, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: font.bold, fontSize: 13, lineHeight: 18, letterSpacing: 0.4 }, // section labels
  number: { fontFamily: font.bold, fontSize: 28, lineHeight: 34, fontVariant: ['tabular-nums'] as const },
} as const;

// --- Spacing: 4 / 8 pt grid.
export const space = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

// Screen side gutter.
export const gutter = space[4];

// --- Radii: four sizes only.
export const radius = {
  sm: 8, // chips, small badges
  md: 14, // inputs, small cards, list rows
  lg: 20, // cards, sheets' inner blocks
  xl: 28, // hero cards, bottom sheets
  pill: 999,
} as const;

// --- Sizes.
export const size = {
  touch: 44, // minimum touch target
  button: 52, // standard button height
  buttonLarge: 60, // primary action on a hero / call screen
  icon: 22,
  iconLarge: 28,
  hairline: 1,
} as const;

// --- Motion. Durations in ms; one easing curve; one spring for physical elements.
export const motion = {
  fast: 150,
  base: 250,
  slow: 400,
  // cubic-bezier(0.22, 1, 0.36, 1): quick start, soft landing. Use with Reanimated's Easing.bezier.
  easing: [0.22, 1, 0.36, 1] as const,
  spring: { stiffness: 300, damping: 30, mass: 1 },
  pressScale: 0.97,
  stagger: 45, // between list items on entrance
} as const;

export type TypeStyle = keyof typeof type;
