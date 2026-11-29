// Text in the Tapy type scale and theme colours.
//   <AppText variant="title">Sara is safe</AppText>
//   <AppText variant="caption" tone="secondary">Updated 2 min ago</AppText>
// includeFontPadding is off so Tajawal sits where its line height says (Android adds extra padding).
import React from 'react';
import { Text, type TextProps, type TextStyle } from 'react-native';
import { useDesign, type Theme } from '../index.ts';
import { type, type TypeStyle } from '../tokens.ts';

export type Tone =
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'onPrimary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'neutral';

export function toneColor(t: Theme, tone: Tone): string {
  switch (tone) {
    case 'secondary':
      return t.color.textSecondary;
    case 'tertiary':
      return t.color.textTertiary;
    case 'onPrimary':
      return t.color.textOnPrimary;
    case 'success':
    case 'warning':
    case 'danger':
    case 'neutral':
      return t.color[tone];
    default:
      return t.color.text;
  }
}

export type AppTextProps = TextProps & {
  variant?: TypeStyle;
  tone?: Tone;
  color?: string;
  align?: TextStyle['textAlign'];
};

export function AppText({ variant = 'body', tone = 'primary', color, align, style, ...rest }: AppTextProps) {
  const t = useDesign();
  return (
    <Text
      {...rest}
      style={[
        type[variant] as TextStyle,
        { color: color ?? toneColor(t, tone), includeFontPadding: false, textAlign: align ?? 'auto' },
        style,
      ]}
    />
  );
}
