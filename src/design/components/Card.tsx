// Card: depth from layered surfaces and a soft shadow, with a 1 px hairline edge instead of borders.
//   <Card>…</Card>                      static
//   <Card onPress={open} accessibilityLabel="Sara's watch">…</Card>   tappable (press scale)
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useDesign } from '../index.ts';
import { radius, space } from '../tokens.ts';
import { Touchable } from './Touchable.tsx';

export type CardProps = {
  children?: React.ReactNode;
  onPress?: () => void;
  variant?: 'surface' | 'sunken' | 'glass';
  elevation?: 'none' | 'low' | 'mid';
  padding?: number;
  radiusSize?: 'md' | 'lg' | 'xl';
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

export function Card({
  children,
  onPress,
  variant = 'surface',
  elevation = 'low',
  padding = space[4],
  radiusSize = 'lg',
  accessibilityLabel,
  accessibilityHint,
  style,
}: CardProps) {
  const t = useDesign();
  const bg = variant === 'sunken' ? t.color.surfaceSunken : variant === 'glass' ? t.color.glass : t.color.surface;
  const look: StyleProp<ViewStyle> = [
    styles.base,
    {
      backgroundColor: bg,
      borderRadius: radius[radiusSize],
      padding,
      borderColor: t.dark ? t.color.highlight : t.color.hairline,
    },
    variant === 'surface' && t.elevation[elevation],
    style,
  ];
  if (onPress) {
    return (
      <Touchable onPress={onPress} accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint} style={look}>
        {children}
      </Touchable>
    );
  }
  return (
    <View style={look} accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { borderWidth: StyleSheet.hairlineWidth },
});
