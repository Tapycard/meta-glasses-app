// Battery ring for the glasses (the SDK reports the glasses only, never the case).
// The arc sweeps to the new level and the number ticks; a bolt shows while charging.
// Colour = state: red when low and not charging, green while charging, otherwise the text colour.
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import Animated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useDesign } from '../index.ts';
import { timing } from '../motion.ts';
import { AnimatedNumber } from '../components/AnimatedNumber.tsx';
import { AppText } from '../components/AppText.tsx';
import { LOW_BATTERY } from './glassesStatus.ts';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function BatteryRing({
  percent,
  charging = false,
  label,
  size = 76,
  stroke = 6,
}: {
  percent: number | null;
  charging?: boolean;
  label?: string;
  size?: number;
  stroke?: number;
}) {
  const t = useDesign();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming((percent ?? 0) / 100, timing('slow'));
  }, [percent, p]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - p.value) }));

  const low = percent !== null && percent <= LOW_BATTERY && !charging;
  const color = charging ? t.color.success : low ? t.color.danger : t.color.text;
  const spoken = percent === null ? `${label ?? 'Battery'}: unknown` : `${label ?? 'Battery'}: ${percent}%${charging ? ', charging' : ''}`;

  return (
    <View style={styles.wrap} accessible accessibilityRole="text" accessibilityLabel={spoken}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.color.surfaceSunken} strokeWidth={stroke} fill="none" />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${c} ${c}`}
            animatedProps={props}
          />
        </Svg>
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          {percent === null ? (
            <AppText variant="callout" tone="tertiary">
              –
            </AppText>
          ) : (
            <View style={styles.row}>
              {charging ? <Ionicons name="flash" size={12} color={color} /> : null}
              <AnimatedNumber value={percent} suffix="%" variant="bodyStrong" style={styles.num} />
            </View>
          )}
        </View>
      </View>
      {label ? (
        <AppText variant="caption" tone="secondary">
          {label}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 6 },
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  num: { paddingTop: 2, fontVariant: ['tabular-nums'] },
});
