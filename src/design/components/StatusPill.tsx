// Compact status pill: "● Online · 76% · updated 2 min ago".
// Colour = state only (success / warning / danger / neutral). The dot breathes while `live`
// (off with Reduce Motion). Changing tone or text crossfades, and screen readers announce it.
//   <StatusPill tone="success" label="Online" detail="76% · 2 min ago" live />
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withTiming, cancelAnimation, Easing } from 'react-native-reanimated';
import { useDesign } from '../index.ts';
import { useMotion } from '../motion.ts';
import { radius, space } from '../tokens.ts';
import { AppText } from './AppText.tsx';

export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral';

export function StatusPill({
  tone,
  label,
  detail,
  live = false,
  size = 'md',
  onDark = false,
}: {
  tone: StatusTone;
  label: string;
  detail?: string;
  live?: boolean;
  size?: 'sm' | 'md';
  onDark?: boolean; // over video / maps: glass background
}) {
  const t = useDesign();
  const fg = t.color[tone];
  const bg = onDark ? t.color.glass : t.color[`${tone}Soft` as const];
  const { ambient } = useMotion();

  const breath = useSharedValue(0);
  useEffect(() => {
    if (live && ambient) {
      breath.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.quad) }), -1, true);
    } else {
      cancelAnimation(breath);
      breath.value = 0;
    }
  }, [live, ambient, breath]);
  const halo = useAnimatedStyle(() => ({ opacity: 0.35 * (1 - breath.value), transform: [{ scale: 1 + breath.value * 1.2 }] }));

  const dot = size === 'sm' ? 7 : 8;
  const spoken = detail ? `${label}, ${detail}` : label;

  return (
    <View
      style={[styles.pill, size === 'sm' ? styles.sm : styles.md, { backgroundColor: bg }]}
      accessible
      accessibilityRole="text"
      accessibilityLabel={spoken}
      accessibilityLiveRegion="polite"
    >
      <View style={{ width: dot, height: dot }}>
        <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: dot, backgroundColor: fg }, halo]} />
        <View style={[StyleSheet.absoluteFill, { borderRadius: dot, backgroundColor: fg }]} />
      </View>
      <Animated.View key={`${tone}|${label}|${detail ?? ''}`} entering={FadeIn.duration(250)} exiting={FadeOut.duration(150)} style={styles.texts}>
        <AppText variant={size === 'sm' ? 'caption' : 'callout'} color={fg} style={styles.label} numberOfLines={1}>
          {label}
        </AppText>
        {detail ? (
          <AppText variant={size === 'sm' ? 'caption' : 'callout'} color={onDark ? t.color.text : t.color.textSecondary} numberOfLines={1} style={styles.detail}>
            {` · ${detail}`}
          </AppText>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderRadius: radius.pill, gap: space[2] },
  md: { paddingHorizontal: space[3], minHeight: 32 },
  sm: { paddingHorizontal: 10, minHeight: 26 },
  texts: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  label: { fontFamily: 'Tajawal-Bold', paddingTop: 2 },
  detail: { paddingTop: 2, flexShrink: 1 },
});
