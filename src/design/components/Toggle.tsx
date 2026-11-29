// Animated switch (spring thumb, colour fades between off and on). Role "switch" for screen readers.
//   <Toggle value={on} onValueChange={setOn} label="Speak alerts on my glasses" />
import React, { useEffect } from 'react';
import { I18nManager, StyleSheet } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useDesign } from '../index.ts';
import { springConfig, timing } from '../motion.ts';
import { Touchable } from './Touchable.tsx';

const W = 52;
const H = 32;
const THUMB = 26;
const PAD = (H - THUMB) / 2;

export function Toggle({
  value,
  onValueChange,
  label,
  disabled,
}: {
  value: boolean;
  onValueChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  const t = useDesign();
  const p = useSharedValue(value ? 1 : 0);
  const c = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    p.value = withSpring(value ? 1 : 0, springConfig());
    c.value = withTiming(value ? 1 : 0, timing('base'));
  }, [value, p, c]);

  const off = t.color.borderStrong;
  const on = t.color.primary;
  const dir = I18nManager.isRTL ? -1 : 1;
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(c.value, [0, 1], [off, on]) }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: dir * p.value * (W - THUMB - PAD * 2) }] }));

  return (
    <Touchable
      onPress={() => onValueChange(!value)}
      disabled={disabled}
      haptic
      scaleTo={0.94}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={8}
    >
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.thumb, { backgroundColor: t.dark && value ? t.color.canvas : '#FFFFFF' }, thumb]} />
      </Animated.View>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  track: { width: W, height: H, borderRadius: H / 2, padding: PAD, justifyContent: 'center' },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
});
