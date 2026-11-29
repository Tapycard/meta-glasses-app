// Motion helpers for Reanimated, built from the motion tokens.
//  - timing('base') / springConfig(): token-based configs for withTiming / withSpring.
//  - useMotion(): respects the phone's "Remove animations" / "Reduce motion" setting.
//    When it is on: no decorative loops (pulses, shimmer, breathing glows), and state changes
//    happen instantly or as a quick fade instead of moving.
// Animate transform and opacity only (no width / height / margins) to stay at 60 fps.
import { Easing, ReduceMotion, useReducedMotion } from 'react-native-reanimated';
import { motion } from './tokens.ts';

const ease = Easing.bezier(...motion.easing);

export function timing(speed: 'fast' | 'base' | 'slow' = 'base') {
  return { duration: motion[speed], easing: ease, reduceMotion: ReduceMotion.System };
}

export function springConfig(overrides: Partial<{ stiffness: number; damping: number; mass: number }> = {}) {
  return { ...motion.spring, ...overrides, reduceMotion: ReduceMotion.System };
}

export function useMotion() {
  const reduced = useReducedMotion();
  return {
    reduced,
    // Decorative loops only run when motion is allowed.
    ambient: !reduced,
    // Duration to use for a state change: instant when reduced.
    duration: (speed: 'fast' | 'base' | 'slow' = 'base') => (reduced ? 0 : motion[speed]),
  };
}
