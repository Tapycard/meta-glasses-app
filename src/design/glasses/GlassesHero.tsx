// The glasses hero: illustration on a soft radial glow.
//  connected  → glow breathes slowly, the glasses float a little, the capture-light dot is lit
//  waiting    → calm rings radiate outward (we're waiting for Meta AI / the glasses)
//  idle       → dimmed glasses, still glow
//  problem    → dimmed glasses, small alert badge
// Becoming connected plays one success moment: a ring bursts outward, a check badge springs in,
// and a light haptic. Reduce Motion: no loops, no burst; the badge just appears.
import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useDesign } from '../index.ts';
import { useMotion, springConfig, timing } from '../motion.ts';
import { GlassesArt } from './GlassesArt.tsx';

export type HeroMode = 'connected' | 'waiting' | 'idle' | 'problem';

export function GlassesHero({ mode, size = 280 }: { mode: HeroMode; size?: number }) {
  const t = useDesign();
  const { ambient, reduced } = useMotion();
  const glowColor = t.dark ? '#FFFFFF' : '#111114';

  // Glow breathing (connected) / resting level.
  const breath = useSharedValue(0);
  // Float of the glasses (connected).
  const float = useSharedValue(0);
  // Dim level of the art.
  const lit = useSharedValue(mode === 'connected' ? 1 : 0);
  // Success moment.
  const burst = useSharedValue(0);
  const badge = useSharedValue(mode === 'connected' || mode === 'problem' ? 1 : 0);

  const prev = useRef<HeroMode | null>(null);

  useEffect(() => {
    lit.value = withTiming(mode === 'connected' ? 1 : mode === 'waiting' ? 0.6 : 0, timing('slow'));

    if (mode === 'connected' && ambient) {
      breath.value = withRepeat(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }), -1, true);
      float.value = withRepeat(withTiming(1, { duration: 3200, easing: Easing.inOut(Easing.sin) }), -1, true);
    } else {
      cancelAnimation(breath);
      cancelAnimation(float);
      breath.value = withTiming(0, timing('slow'));
      float.value = withTiming(0, timing('slow'));
    }

    const becameConnected = prev.current !== null && prev.current !== 'connected' && mode === 'connected';
    if (becameConnected) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (!reduced) {
        burst.value = 0;
        burst.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) });
        badge.value = 0;
        badge.value = withDelay(250, withSpring(1, springConfig({ stiffness: 260, damping: 14 })));
      } else {
        badge.value = 1;
      }
    } else {
      badge.value = withTiming(mode === 'connected' || mode === 'problem' ? 1 : 0, timing('base'));
    }
    prev.current = mode;
  }, [mode, ambient, reduced, breath, float, lit, burst, badge]);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + lit.value * 0.35 + breath.value * 0.3,
    transform: [{ scale: 0.92 + breath.value * 0.1 }],
  }));
  const artStyle = useAnimatedStyle(() => ({
    opacity: 0.45 + lit.value * 0.55,
    transform: [{ translateY: -4 * float.value }],
  }));
  const burstStyle = useAnimatedStyle(() => ({
    opacity: burst.value === 0 || burst.value === 1 ? 0 : 0.5 * (1 - burst.value),
    transform: [{ scale: 0.6 + burst.value * 0.9 }],
  }));
  const badgeStyle = useAnimatedStyle(() => ({ opacity: badge.value, transform: [{ scale: 0.4 + badge.value * 0.6 }] }));

  const art = size * 0.72;
  return (
    <View style={{ width: size, height: size * 0.72, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* Radial glow from our own ink/white, never a new hue */}
      <Animated.View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }, glowStyle]}>
        <Svg width={size} height={size}>
          <Defs>
            <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={glowColor} stopOpacity={t.dark ? 0.2 : 0.09} />
              <Stop offset="0.45" stopColor={glowColor} stopOpacity={t.dark ? 0.07 : 0.035} />
              <Stop offset="1" stopColor={glowColor} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={size / 2} cy={size / 2} r={size / 2} fill="url(#glow)" />
        </Svg>
      </Animated.View>

      {mode === 'waiting' && ambient ? <Ripples size={size * 0.7} color={t.color.text} /> : null}

      {/* Success burst */}
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', width: size * 0.7, height: size * 0.7, borderRadius: size, borderWidth: 2, borderColor: t.color.text }, burstStyle]}
      />

      <Animated.View style={artStyle}>
        <GlassesArt width={art} lit={mode === 'connected'} dim={mode !== 'connected'} />
        <Animated.View
          style={[
            styles.badge,
            {
              backgroundColor: mode === 'problem' ? t.color.warning : t.color.success,
              borderColor: t.color.canvas,
              right: art * 0.02,
              bottom: -art * 0.02,
            },
            badgeStyle,
          ]}
        >
          <Ionicons name={mode === 'problem' ? 'alert' : 'checkmark'} size={16} color={t.color.canvas} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

// Calm concentric rings radiating outward while we wait.
function Ripples({ size, color }: { size: number; color: string }) {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <Ripple key={i} size={size} color={color} delay={i * 900} />
      ))}
    </>
  );
}

function Ripple({ size, color, delay }: { size: number; color: string; delay: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withRepeat(withTiming(1, { duration: 2700, easing: Easing.out(Easing.quad) }), -1, false));
    return () => cancelAnimation(p);
  }, [delay, p]);
  const style = useAnimatedStyle(() => ({ opacity: 0.32 * (1 - p.value), transform: [{ scale: 0.55 + p.value * 0.75 }] }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', width: size, height: size, borderRadius: size, borderWidth: 1.5, borderColor: color }, style]}
    />
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

