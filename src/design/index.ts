// Tapy design system: import everything from here.
//   import { useDesign, type, space, radius, motion } from '../design';
//   const { color, elevation } = useDesign();
import { useContext } from 'react';
// @ts-ignore: plain JS context module
import { ThemeContext } from '../../context/ThemeContext';
import { lightTheme, type Theme } from './theme.ts';

export { ink, status, alpha } from './palette.ts';
export { font, type, space, gutter, radius, size, motion } from './tokens.ts';
export { lightTheme, darkTheme, type Theme } from './theme.ts';
export { contrast } from './contrast.ts';
export { useMotion, timing, springConfig } from './motion.ts';

// Current theme (light by default). Outside a ThemeProvider (tests, previews) it falls back to light.
export function useDesign(): Theme {
  const ctx = useContext(ThemeContext) as { design?: Theme } | undefined;
  return ctx?.design ?? lightTheme;
}
