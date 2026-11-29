// Buttons. One primary per screen.
//   <Button title="Open live view" icon="videocam-outline" onPress={open} />
//   <Button variant="secondary" title="Not now" onPress={close} />
//   <Button variant="ghost" title="Get help" onPress={help} />
//   <Button variant="danger" title="Remove watch" onPress={remove} />
import React from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesign } from '../index.ts';
import { radius, size, space } from '../tokens.ts';
import { AppText } from './AppText.tsx';
import { Touchable } from './Touchable.tsx';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export type ButtonProps = {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  size?: 'md' | 'lg';
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  haptic?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  size: s = 'md',
  icon,
  iconRight,
  loading = false,
  disabled = false,
  fullWidth = true,
  haptic = variant === 'primary',
  accessibilityLabel,
  accessibilityHint,
  style,
}: ButtonProps) {
  const t = useDesign();
  const c = t.color;
  const bg = variant === 'primary' ? c.primary : variant === 'secondary' ? c.secondary : variant === 'danger' ? c.danger : 'transparent';
  const fg =
    variant === 'primary' ? c.textOnPrimary : variant === 'danger' ? (t.dark ? c.canvas : '#FFFFFF') : c.text;
  const inactive = disabled || loading;

  return (
    <Touchable
      onPress={inactive ? undefined : onPress}
      disabled={inactive}
      dim={disabled && !loading}
      haptic={haptic}
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ busy: loading }}
      style={[
        styles.base,
        { height: s === 'lg' ? size.buttonLarge : size.button, backgroundColor: bg },
        fullWidth ? styles.full : styles.hug,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Ionicons name={icon} size={s === 'lg' ? 24 : 21} color={fg} /> : null}
          <AppText variant="bodyStrong" color={fg} numberOfLines={1} style={[styles.label, s === 'lg' && styles.labelLarge]}>
            {title}
          </AppText>
          {iconRight ? <Ionicons name={iconRight} size={20} color={fg} /> : null}
        </View>
      )}
    </Touchable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.md + 4, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[5] },
  full: { alignSelf: 'stretch' },
  hug: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  // Tajawal sits high in its line box; nudge it down to look optically centred.
  label: { paddingTop: 3 },
  labelLarge: { fontSize: 18, lineHeight: 26 },
});
