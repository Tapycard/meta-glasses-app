// Empty / error / offline states. Never a dead end: a clear cause, ONE primary action, and an
// optional secondary link.
//   <EmptyState icon="watch-outline" title="No watch yet" body="Add a Tapy watch to see where they are." action={{ label: 'Add a watch', onPress }} />
//   <ErrorState title="Couldn't load the location" body="The server didn't answer." onRetry={reload} />
//   <OfflineState onRetry={reload} />
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useDesign } from '../index.ts';
import { radius, space } from '../tokens.ts';
import { AppText } from './AppText.tsx';
import { Button, type IconName } from './Button.tsx';

type Action = { label: string; onPress: () => void };

export function StateView({
  icon,
  title,
  body,
  action,
  secondary,
  tone = 'neutral',
  compact = false,
  style,
}: {
  icon: IconName;
  title: string;
  body?: string;
  action?: Action;
  secondary?: Action;
  tone?: 'neutral' | 'danger' | 'warning';
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useDesign();
  const fg = tone === 'neutral' ? t.color.text : t.color[tone];
  const bg = tone === 'neutral' ? t.color.surfaceSunken : t.color[`${tone}Soft` as const];
  return (
    <Animated.View
      entering={FadeInDown.duration(300)}
      style={[styles.wrap, compact && styles.compact, style]}
      accessibilityLiveRegion={tone === 'neutral' ? 'none' : 'polite'}
    >
      <View style={[styles.badge, compact && styles.badgeSmall, { backgroundColor: bg }]}>
        <Ionicons name={icon} size={compact ? 24 : 30} color={fg} />
      </View>
      <AppText variant={compact ? 'bodyStrong' : 'headline'} align="center" accessibilityRole="header">
        {title}
      </AppText>
      {body ? (
        <AppText variant="callout" tone="secondary" align="center" style={styles.body}>
          {body}
        </AppText>
      ) : null}
      {action || secondary ? (
        <View style={styles.actions}>
          {action ? <Button title={action.label} onPress={action.onPress} /> : null}
          {secondary ? <Button variant="ghost" title={secondary.label} onPress={secondary.onPress} haptic={false} /> : null}
        </View>
      ) : null}
    </Animated.View>
  );
}

export function EmptyState(props: Omit<React.ComponentProps<typeof StateView>, 'tone'>) {
  return <StateView {...props} tone="neutral" />;
}

export function ErrorState({
  title = 'Something went wrong',
  body = 'Please try again in a moment.',
  onRetry,
  retryLabel = 'Try again',
  help,
  compact,
}: {
  title?: string;
  body?: string;
  onRetry?: () => void;
  retryLabel?: string;
  help?: Action;
  compact?: boolean;
}) {
  return (
    <StateView
      icon="alert-circle-outline"
      tone="danger"
      title={title}
      body={body}
      action={onRetry ? { label: retryLabel, onPress: onRetry } : undefined}
      secondary={help}
      compact={compact}
    />
  );
}

export function OfflineState({
  title = 'You’re offline',
  body = 'Check Wi-Fi or mobile data. We’ll show the latest information when you’re back.',
  onRetry,
  compact,
}: {
  title?: string;
  body?: string;
  onRetry?: () => void;
  compact?: boolean;
}) {
  return (
    <StateView
      icon="cloud-offline-outline"
      tone="warning"
      title={title}
      body={body}
      action={onRetry ? { label: 'Try again', onPress: onRetry } : undefined}
      compact={compact}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: space[6], paddingVertical: space[10], gap: space[3] },
  compact: { paddingVertical: space[6], gap: space[2] },
  badge: { width: 68, height: 68, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', marginBottom: space[1] },
  badgeSmall: { width: 52, height: 52, borderRadius: radius.lg },
  body: { maxWidth: 320 },
  actions: { alignSelf: 'stretch', gap: space[1], marginTop: space[3] },
});
