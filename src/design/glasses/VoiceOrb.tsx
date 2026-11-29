// The Awareness orb on the wearer's phone. Shows what Tapy is doing, in motion only as a bonus
// (the wearer hears every state; the orb is for low-vision users and anyone helping):
//  idle      → still, dimmed
//  watching  → slow ripples, core breathing (Awareness on, looking around)
//  thinking  → a rotating arc ("What's in front of me?" in progress)
//  speaking  → a small waveform in the core
//  warning   → amber ring, no motion (camera off / no connection)
// Monochrome; Reduce Motion shows the same states without movement.
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useDesign } from '../index.ts';
import { useMotion, timing } from '../motion.ts';

export type OrbState = 'idle' | 'watching' | 'thinking' | 'speaking' | 'warning';

export function VoiceOrb({ state, size = 168 }: { state: OrbState; size?: number }) {
  const t = useDesign();
  const { ambient } = useMotion();
  const glow = t.dark ? '#FFFFFF' : '#111114';
  const core = size * 0.5;

  const breath = useSharedValue(0);
  const spin = useSharedValue(0);
  const on = useSharedValue(state === 'idle' ? 0 : 1);

  useEffect(() => {
    on.value = withTiming(state === 'idle' ? 0 : 1, timing('slow'));
    if (ambient && (state === 'watching' || state === 'speaking')) {
      breath.value = withRepeat(withTiming(1, { duration: state === 'speaking' ? 700 : 2200, easing: Easing.inOut(Easing.sin) }), -1, true);
    } else {
      cancelAnimation(breath);
      breath.value = withTiming(0, timing('base'));
    }
    if (ambient && state === 'thinking') {
      spin.value = 0;
      spin.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.linear }), -1, false);
    } else {
      cancelAnimation(spin);
      spin.value = 0;
    }
  }, [state, ambient, breath, spin, on]);

  const coreStyle = useAnimatedStyle(() => ({ transform: [{ scale: 0.94 + breath.value * 0.08 }], opacity: 0.55 + on.value * 0.45 }));
  const haloStyle = useAnimatedStyle(() => ({ opacity: 0.4 + on.value * 0.6 }));
  const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }));

  const ring = state === 'warning' ? t.color.warning : t.color.text;
  const icon = state === 'warning' ? 'alert' : state === 'idle' ? 'eye-off-outline' : 'eye-outline';

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, haloStyle]}>
        <Svg width={size} height={size}>
          <Defs>
            <RadialGradient id="orb" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={glow} stopOpacity={t.dark ? 0.22 : 0.1} />
              <Stop offset="1" stopColor={glow} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={size / 2} cy={size / 2} r={size / 2} fill="url(#orb)" />
        </Svg>
      </Animated.View>

      {state === 'watching' && ambient ? [0, 1].map((i) => <OrbRipple key={i} size={core} color={t.color.text} delay={i * 1100} />) : null}

      {state === 'thinking' ? (
        <Animated.View style={[{ position: 'absolute', width: core + 22, height: core + 22 }, spinStyle]}>
          <Svg width={core + 22} height={core + 22}>
            <Circle
              cx={(core + 22) / 2}
              cy={(core + 22) / 2}
              r={(core + 22) / 2 - 2}
              stroke={t.color.text}
              strokeWidth={3}
              strokeLinecap="round"
              strokeDasharray={`${(core + 22) * 0.7} ${(core + 22) * 3}`}
              fill="none"
            />
          </Svg>
        </Animated.View>
      ) : null}

      <Animated.View
        style={[
          styles.core,
          { width: core, height: core, borderRadius: core / 2, backgroundColor: t.dark ? t.color.surfaceRaised : t.color.surface, borderColor: ring },
          t.elevation.mid,
          coreStyle,
        ]}
      >
        {state === 'speaking' ? <Wave color={t.color.text} active={ambient} /> : <Ionicons name={icon} size={core * 0.36} color={state === 'warning' ? t.color.warning : t.color.text} />}
      </Animated.View>
    </View>
  );
}

function OrbRipple({ size, color, delay }: { size: number; color: string; delay: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withRepeat(withTiming(1, { duration: 2200, easing: Easing.out(Easing.quad) }), -1, false));
    return () => cancelAnimation(p);
  }, [delay, p]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 * (1 - p.value), transform: [{ scale: 1 + p.value * 0.9 }] }));
  return <Animated.View style={[{ position: 'absolute', width: size, height: size, borderRadius: size, borderWidth: 1.5, borderColor: color }, style]} />;
}

function Wave({ color, active }: { color: string; active: boolean }) {
  return (
    <View style={styles.wave}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Bar key={i} color={color} delay={i * 110} active={active} rest={[0.35, 0.7, 1, 0.7, 0.35][i]} />
      ))}
    </View>
  );
}

function Bar({ color, delay, active, rest }: { color: string; delay: number; active: boolean; rest: number }) {
  const p = useSharedValue(rest);
  useEffect(() => {
    if (!active) return;
    p.value = withDelay(delay, withRepeat(withTiming(1, { duration: 420, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(p);
  }, [active, delay, p]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: 0.3 + p.value * 0.7 }] }));
  return <Animated.View style={[{ width: 5, height: 30, borderRadius: 3, backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  core: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
