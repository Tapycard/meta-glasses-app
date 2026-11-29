// Settings / list row: icon tile, title, optional subtitle, and a value, chevron or control on the end.
// At least 56 pt tall. Tappable rows press-scale; rows with a control (e.g. Toggle) are not tappable.
//   <ListRow icon="notifications-outline" title="Hear alerts on my glasses" subtitle="SOS, fall, zones" onPress={open} />
//   <ListRow icon="moon-outline" title="Dark mode" accessory={<Toggle … />} />
import React from 'react';
import { I18nManager, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesign } from '../index.ts';
import { radius, space } from '../tokens.ts';
import { AppText } from './AppText.tsx';
import type { IconName } from './Button.tsx';
import { Touchable } from './Touchable.tsx';

export function ListRow({
  icon,
  title,
  subtitle,
  value,
  accessory,
  onPress,
  destructive = false,
  chevron = !!onPress,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  value?: string;
  accessory?: React.ReactNode;
  onPress?: () => void;
  destructive?: boolean;
  chevron?: boolean;
}) {
  const t = useDesign();
  const fg = destructive ? t.color.danger : t.color.text;
  const content = (
    <>
      {icon ? (
        <View style={[styles.icon, { backgroundColor: destructive ? t.color.dangerSoft : t.color.surfaceSunken }]}>
          <Ionicons name={icon} size={20} color={fg} />
        </View>
      ) : null}
      <View style={styles.texts}>
        <AppText variant="body" color={fg} numberOfLines={2} style={styles.title}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="secondary" numberOfLines={3}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {value ? (
        <AppText variant="callout" tone="secondary" numberOfLines={1} style={styles.value}>
          {value}
        </AppText>
      ) : null}
      {accessory}
      {chevron ? (
        <Ionicons name={I18nManager.isRTL ? 'chevron-back' : 'chevron-forward'} size={18} color={t.color.textTertiary} />
      ) : null}
    </>
  );
  if (onPress) {
    return (
      <Touchable
        onPress={onPress}
        scaleTo={0.985}
        accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')}
        style={styles.row}
      >
        {content}
      </Touchable>
    );
  }
  return <View style={styles.row}>{content}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 56, paddingVertical: space[2] },
  icon: { width: 36, height: 36, borderRadius: radius.md - 4, alignItems: 'center', justifyContent: 'center' },
  texts: { flex: 1, gap: 2 },
  title: { paddingTop: 2 },
  value: { maxWidth: '40%', paddingTop: 2 },
});
