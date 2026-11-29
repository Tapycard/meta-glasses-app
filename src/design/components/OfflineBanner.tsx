// Phone offline: a slim banner that slides down from the top and is announced once.
// "Unknown" (NetInfo still checking) counts as online, so it never flashes at app start.
//   <OfflineBanner />          put once near the top of a screen (or the app root)
//   const online = useOnline();
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNetInfo } from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import Animated, { SlideInUp, SlideOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDesign } from '../index.ts';
import { radius, space } from '../tokens.ts';
import { AppText } from './AppText.tsx';

export function useOnline(): boolean {
  const net = useNetInfo();
  if (net.isConnected === false) return false;
  if (net.isInternetReachable === false) return false;
  return true;
}

export function OfflineBanner({
  message = 'You’re offline. Showing the last known information.',
  topInset,
}: {
  message?: string;
  topInset?: number;
}) {
  const online = useOnline();
  const t = useDesign();
  const insets = useSafeAreaInsets();
  if (online) return null;
  return (
    <Animated.View
      entering={SlideInUp.duration(300)}
      exiting={SlideOutUp.duration(200)}
      style={[styles.wrap, { top: (topInset ?? insets.top) + space[2] }]}
      pointerEvents="none"
    >
      <View
        style={[styles.banner, { backgroundColor: t.color.primary }, t.elevation.mid]}
        accessible
        accessibilityRole="alert"
        accessibilityLiveRegion="assertive"
        accessibilityLabel={message}
      >
        <Ionicons name="cloud-offline-outline" size={18} color={t.color.textOnPrimary} />
        <AppText variant="callout" tone="onPrimary" style={styles.text} numberOfLines={2}>
          {message}
        </AppText>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space[4], right: space[4], zIndex: 100, alignItems: 'center' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: space[4], paddingVertical: 10, borderRadius: radius.pill },
  text: { flexShrink: 1, paddingTop: 2 },
});
