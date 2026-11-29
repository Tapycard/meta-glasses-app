// The one pressable for the whole app: subtle press scale (0.97) + slight dim, optional light haptic,
// and a 44 pt minimum touch target via hitSlop. Every tappable thing is built on this.
// Pass an accessibilityLabel when the content is not plain text (icons, images).
import React from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { motion } from '../tokens.ts';
import { springConfig, timing } from '../motion.ts';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type TouchableProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  haptic?: boolean; // light tap feel; use for toggles, main actions, success moments
  dim?: boolean; // show as unavailable (40% opacity). Defaults to `disabled`.
  scaleTo?: number;
  children?: React.ReactNode;
};

export function Touchable({
  style,
  haptic = false,
  scaleTo = motion.pressScale,
  onPressIn,
  onPressOut,
  onPress,
  disabled,
  accessibilityRole = 'button',
  accessibilityState,
  hitSlop = 6,
  dim,
  children,
  ...rest
}: TouchableProps) {
  const pressed = useSharedValue(0);
  // The dim level lives in the animated style: a static opacity in `style` would be overridden.
  const base = (dim ?? !!disabled) ? 0.4 : 1;
  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - (1 - scaleTo) * pressed.value }],
    opacity: base * (1 - 0.08 * pressed.value),
  }));

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ disabled: !!disabled, ...accessibilityState }}
      onPressIn={(e) => {
        pressed.value = withSpring(1, springConfig({ stiffness: 500 }));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        pressed.value = withTiming(0, timing('fast'));
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress?.(e);
      }}
      style={[style, animated]}
    >
      {children}
    </AnimatedPressable>
  );
}
