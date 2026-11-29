// Skeleton loaders with a soft shimmer, used instead of spinners while content loads.
// With Reduce Motion the shimmer stops and a calm static block is shown.
//   <Skeleton width={120} height={20} />
//   <SkeletonText lines={3} />
//   <SkeletonCard />
import React, { useEffect, useState } from 'react';
import { I18nManager, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useDesign } from '../index.ts';
import { useMotion } from '../motion.ts';
import { radius, space } from '../tokens.ts';

export function Skeleton({
  width = '100%',
  height = 16,
  rounded = radius.sm,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  rounded?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useDesign();
  const { ambient } = useMotion();
  const [w, setW] = useState(0);
  const x = useSharedValue(0);

  useEffect(() => {
    if (!ambient || w === 0) {
      cancelAnimation(x);
      return;
    }
    x.value = 0;
    x.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.ease) }), -1, false);
  }, [ambient, w, x]);

  const dir = I18nManager.isRTL ? -1 : 1;
  const shine = useAnimatedStyle(() => ({ transform: [{ translateX: dir * (-w + x.value * 2 * w) }] }));

  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[{ width, height, borderRadius: rounded, backgroundColor: t.color.skeleton, overflow: 'hidden' }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {ambient && w > 0 ? (
        <Animated.View style={[StyleSheet.absoluteFill, shine]}>
          <LinearGradient
            colors={['rgba(255,255,255,0)', t.color.skeletonShine, 'rgba(255,255,255,0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

export function SkeletonText({ lines = 3, lastWidth = '60%' }: { lines?: number; lastWidth?: DimensionValue }) {
  return (
    <View style={{ gap: space[2] }}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} height={14} width={i === lines - 1 ? lastWidth : '100%'} />
      ))}
    </View>
  );
}

// A card-shaped placeholder: avatar + two lines. Announces "Loading" once for screen readers.
export function SkeletonCard({ label = 'Loading' }: { label?: string }) {
  const t = useDesign();
  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={[styles.card, { backgroundColor: t.color.surface, borderColor: t.color.hairline }, t.elevation.low]}
    >
      <Skeleton width={48} height={48} rounded={24} />
      <View style={{ flex: 1, gap: space[2] }}>
        <Skeleton width="55%" height={18} />
        <Skeleton width="80%" height={14} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    padding: space[4],
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
