// Icon-only button: always 44 x 44 and always labelled (screen readers say the label).
//   <IconButton icon="settings-outline" label="Settings" onPress={...} />
import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesign } from '../index.ts';
import { size } from '../tokens.ts';
import type { IconName } from './Button.tsx';
import { Touchable } from './Touchable.tsx';

export function IconButton({
  icon,
  label,
  onPress,
  variant = 'plain',
  disabled,
  style,
}: {
  icon: IconName;
  label: string;
  onPress?: () => void;
  variant?: 'plain' | 'filled' | 'glass';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useDesign();
  const bg = variant === 'filled' ? t.color.secondary : variant === 'glass' ? t.color.glass : 'transparent';
  return (
    <Touchable
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      style={[styles.base, { backgroundColor: bg }, variant === 'glass' && t.elevation.low, style]}
    >
      <Ionicons name={icon} size={size.icon} color={t.color.text} />
    </Touchable>
  );
}

const styles = StyleSheet.create({
  base: { width: size.touch, height: size.touch, borderRadius: size.touch / 2, alignItems: 'center', justifyContent: 'center' },
});
