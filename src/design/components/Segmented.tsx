// Segmented control with a sliding indicator (spring). Works left-to-right and right-to-left.
//   <Segmented options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }]} value={lang} onChange={setLang} />
import React, { useEffect, useState } from 'react';
import { I18nManager, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useDesign } from '../index.ts';
import { springConfig } from '../motion.ts';
import { radius, space } from '../tokens.ts';
import { AppText } from './AppText.tsx';
import { Touchable } from './Touchable.tsx';

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  label?: string; // what the group is, for screen readers
}) {
  const t = useDesign();
  const [w, setW] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const seg = w > 0 ? (w - 8) / options.length : 0;
  const x = useSharedValue(0);
  const dir = I18nManager.isRTL ? -1 : 1;
  useEffect(() => {
    x.value = withSpring(dir * index * seg, springConfig());
  }, [index, seg, dir, x]);
  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: t.color.surfaceSunken }]}
      accessibilityRole="tablist"
      accessibilityLabel={label}
    >
      {seg > 0 ? (
        <Animated.View
          style={[styles.indicator, { width: seg, backgroundColor: t.dark ? t.color.surfaceRaised : t.color.surface }, t.elevation.low, indicator]}
        />
      ) : null}
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Touchable
            key={o.value}
            onPress={() => onChange(o.value)}
            haptic={!selected}
            scaleTo={0.98}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={o.label}
            style={styles.option}
          >
            <AppText variant="callout" tone={selected ? 'primary' : 'secondary'} style={[styles.text, selected && styles.selected]} numberOfLines={1}>
              {o.label}
            </AppText>
          </Touchable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: radius.md, padding: 4, minHeight: 44 },
  indicator: { position: 'absolute', top: 4, bottom: 4, start: 4, borderRadius: radius.md - 4 },
  option: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[2], minHeight: 36 },
  text: { paddingTop: 2 },
  selected: { fontFamily: 'Tajawal-Bold' },
});
