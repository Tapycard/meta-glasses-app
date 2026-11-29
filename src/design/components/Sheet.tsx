// Bottom sheet: backdrop fades, panel springs up; tap the backdrop or Android back to close.
//   <Sheet visible={open} onClose={() => setOpen(false)} title="Share this watch">…</Sheet>
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDesign } from '../index.ts';
import { springConfig, timing } from '../motion.ts';
import { radius, space } from '../tokens.ts';
import { AppText } from './AppText.tsx';
import { IconButton } from './IconButton.tsx';

export function Sheet({
  visible,
  onClose,
  title,
  children,
  closeLabel = 'Close',
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children?: React.ReactNode;
  closeLabel?: string;
}) {
  const t = useDesign();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const p = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      p.value = withSpring(1, springConfig({ damping: 32 }));
    } else if (mounted) {
      p.value = withTiming(0, timing('fast'), (finished) => {
        if (finished) runOnJS(setMounted)(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const backdrop = useAnimatedStyle(() => ({ opacity: p.value }));
  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - p.value) * 480 }] }));

  if (!mounted) return null;
  return (
    <Modal transparent visible statusBarTranslucent onRequestClose={onClose} animationType="none">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: t.color.overlay }, backdrop]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel} />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.panel,
          { backgroundColor: t.dark ? t.color.surfaceRaised : t.color.surface, paddingBottom: insets.bottom + space[4] },
          t.elevation.high,
          panel,
        ]}
      >
        <View style={[styles.grabber, { backgroundColor: t.color.border }]} />
        {title ? (
          <View style={styles.header}>
            <AppText variant="headline" accessibilityRole="header" style={styles.title}>
              {title}
            </AppText>
            <IconButton icon="close" label={closeLabel} onPress={onClose} variant="filled" />
          </View>
        ) : null}
        {children}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: space[4],
    paddingTop: space[2],
    maxHeight: '88%',
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginBottom: space[2] },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space[3] },
  title: { flex: 1, paddingTop: 2 },
});
