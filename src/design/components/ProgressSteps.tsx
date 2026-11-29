// Step indicator for set-up flows, e.g. ["Open Meta AI", "Approve", "Back in Tapy", "Ready"].
// Bars fill with a smooth scale (transform only); the current step's label is bold.
// Screen readers hear "Step 2 of 4: Approve".
import React, { useEffect } from 'react';
import { I18nManager, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useDesign } from '../index.ts';
import { timing } from '../motion.ts';
import { radius, space } from '../tokens.ts';
import { AppText } from './AppText.tsx';

export function ProgressSteps({ steps, current, done = false }: { steps: string[]; current: number; done?: boolean }) {
  const t = useDesign();
  const index = Math.max(0, Math.min(current, steps.length - 1));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={done ? `All ${steps.length} steps done` : `Step ${index + 1} of ${steps.length}: ${steps[index]}`}
      accessibilityValue={{ min: 0, max: steps.length, now: done ? steps.length : index + 1 }}
      accessibilityLiveRegion="polite"
      style={styles.row}
    >
      {steps.map((label, i) => {
        const state = done || i < index ? 'done' : i === index ? 'current' : 'todo';
        return (
          <View key={label} style={styles.step}>
            <Bar filled={state !== 'todo'} track={t.color.surfaceSunken} fill={t.color.primary} />
            <AppText
              variant="caption"
              tone={state === 'todo' ? 'tertiary' : 'primary'}
              numberOfLines={2}
              style={state === 'current' ? styles.current : undefined}
            >
              {label}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

function Bar({ filled, track, fill }: { filled: boolean; track: string; fill: string }) {
  const p = useSharedValue(filled ? 1 : 0);
  useEffect(() => {
    p.value = withTiming(filled ? 1 : 0, timing('slow'));
  }, [filled, p]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: p.value }] }));
  return (
    <View style={[styles.track, { backgroundColor: track }]}>
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: fill, transformOrigin: I18nManager.isRTL ? 'right' : 'left' }, style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space[2] },
  step: { flex: 1, gap: space[2] },
  track: { height: 4, borderRadius: radius.pill, overflow: 'hidden' },
  current: { fontFamily: 'Tajawal-Bold' },
});
