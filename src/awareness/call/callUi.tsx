// Shared look for the glasses video call screens, in the Tapy monochrome palette (src/design):
// ink surfaces, green only for accept / live, red only for hang up, Tajawal font.
// Layout follows the usual video-call pattern: full-screen video, small draggable self-view,
// name + timer on top, round controls in a bar at the bottom.
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, Easing, PanResponder, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { alpha, ink, status } from '../../design/palette.ts';

export const C = {
  // Tapy monochrome (src/design): ink tints for surfaces, status colours only for call states.
  navy: ink[900],
  navyDeep: ink[950],
  navyLight: ink[800],
  green: status.light.success, // accept / call again (white text: AA)
  greenBright: status.dark.success, // "live" dots on dark
  greenSoft: ink[300], // secondary accents on dark
  red: status.light.danger, // hang up (white icon: AA)
  white: '#FFFFFF',
  muted: 'rgba(255,255,255,0.72)',
  glass: alpha(ink[950], 0.72),
};

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

type IconName = React.ComponentProps<typeof Ionicons>['name'];

// Round call control with a label underneath.
export function RoundButton({
  icon,
  label,
  onPress,
  kind = 'normal',
  on = false,
  size = 60,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  kind?: 'normal' | 'end' | 'accept';
  on?: boolean;
  size?: number;
}) {
  const bg = kind === 'end' ? C.red : kind === 'accept' ? C.green : on ? C.white : 'rgba(255,255,255,0.14)';
  const fg = kind === 'normal' && on ? C.navy : C.white;
  return (
    <View style={styles.roundWrap}>
      <View style={styles.slot}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={kind === 'normal' ? { selected: on } : undefined}
        style={({ pressed }) => [styles.round, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg, transform: [{ scale: pressed ? 0.93 : 1 }] }]}
      >
        <Ionicons
          name={icon}
          size={Math.round(size * 0.42)}
          color={fg}
          style={kind === 'end' && icon === 'call' ? { transform: [{ rotate: '135deg' }] } : undefined}
        />
      </Pressable>
      </View>
      <Text style={styles.roundLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

// Rounded bar that holds the controls, pinned to the bottom.
export function ControlBar({ children, bottomInset }: { children: React.ReactNode; bottomInset: number }) {
  return (
    <View style={[styles.barOuter, { paddingBottom: bottomInset + 14 }]} pointerEvents="box-none">
      <View style={styles.bar}>{children}</View>
    </View>
  );
}

// Name, status line and a small "Tapy Aman Vision" label over the top of the video.
export function CallHeader({
  topInset,
  name,
  status,
  live,
  onMinimize,
  demo,
}: {
  topInset: number;
  name: string;
  status: string;
  live?: boolean;
  onMinimize?: () => void;
  demo?: boolean;
}) {
  return (
    <LinearGradient colors={['rgba(18,24,33,0.9)', 'rgba(18,24,33,0)']} style={[styles.header, { paddingTop: topInset + 8 }]} pointerEvents="box-none">
      <View style={styles.headerRow}>
        {onMinimize ? (
          <Pressable onPress={onMinimize} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={styles.headerIcon}>
            <Ionicons name="chevron-down" size={24} color={C.white} />
          </Pressable>
        ) : (
          <View style={styles.headerSpacer} />
        )}
        <View style={styles.headerText}>
          <View style={styles.brandRow}>
            <Ionicons name="lock-closed" size={11} color={C.greenSoft} />
            <Text style={styles.brand}>Tapy Aman Vision{demo ? ' · demo' : ''}</Text>
          </View>
          <Text style={styles.headerName} numberOfLines={1} accessibilityRole="header">
            {name}
          </Text>
          <View style={styles.statusRow}>
            {live ? <View style={styles.liveDot} /> : null}
            <Text style={styles.headerStatus} accessibilityLiveRegion="polite">
              {status}
            </Text>
          </View>
        </View>
        <View style={styles.headerSpacer} />
      </View>
    </LinearGradient>
  );
}

// Big avatar with a soft pulsing ring (ringing / no video yet).
export function PulseAvatar({ icon, pulsing = true, size = 128 }: { icon: IconName; pulsing?: boolean; size?: number }) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!pulsing) return;
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [pulsing, pulse]);
  const ring = (delay: number) => ({
    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45 - delay, 0] }),
    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7 + delay] }) }],
  });
  return (
    <View style={{ width: size * 1.8, height: size * 1.8, alignItems: 'center', justifyContent: 'center' }}>
      {pulsing ? (
        <>
          <Animated.View style={[styles.ring, { width: size, height: size, borderRadius: size / 2 }, ring(0)]} />
          <Animated.View style={[styles.ring, { width: size, height: size, borderRadius: size / 2 }, ring(0.15)]} />
        </>
      ) : null}
      <LinearGradient
        colors={[ink[700], ink[900]]}
        style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: alpha('#FFFFFF', 0.12) }}
      >
        <Ionicons name={icon} size={size * 0.45} color={C.white} />
      </LinearGradient>
    </View>
  );
}

// Small self-view in a corner; drag it anywhere, it snaps to the nearest side.
export function DraggablePip({ children, topInset, bottomSpace, style }: { children: React.ReactNode; topInset: number; bottomSpace: number; style?: ViewStyle }) {
  const { width: W, height: H } = Dimensions.get('window');
  const PIP_W = 112;
  const PIP_H = 168;
  const MARGIN = 14;
  const pos = useRef(new Animated.ValueXY({ x: W - PIP_W - MARGIN, y: topInset + 96 })).current;
  const start = useRef({ x: 0, y: 0 });

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 4,
        onPanResponderGrant: () => {
          start.current = { x: (pos.x as any)._value, y: (pos.y as any)._value };
        },
        onPanResponderMove: (_, g) => pos.setValue({ x: start.current.x + g.dx, y: start.current.y + g.dy }),
        onPanResponderRelease: (_, g) => {
          const x = start.current.x + g.dx;
          const y = start.current.y + g.dy;
          const snapX = x + PIP_W / 2 < W / 2 ? MARGIN : W - PIP_W - MARGIN;
          const snapY = Math.min(Math.max(y, topInset + 80), H - bottomSpace - PIP_H - MARGIN);
          Animated.spring(pos, { toValue: { x: snapX, y: snapY }, useNativeDriver: false, friction: 7 }).start();
        },
      }),
    [W, H, topInset, bottomSpace, pos],
  );

  return (
    <Animated.View {...responder.panHandlers} style={[styles.pip, { width: PIP_W, height: PIP_H, transform: pos.getTranslateTransform() }, style]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  roundWrap: { alignItems: 'center', gap: 7, minWidth: 66 },
  slot: { height: 72, alignItems: 'center', justifyContent: 'center' },
  round: { alignItems: 'center', justifyContent: 'center' },
  roundLabel: { color: C.white, fontFamily: 'Tajawal-Medium', fontSize: 13 },
  barOuter: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14 },
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-start',
    paddingTop: 16,
    paddingBottom: 12,
    paddingHorizontal: 8,
    borderRadius: 30,
    backgroundColor: C.glass,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  header: { position: 'absolute', left: 0, right: 0, top: 0, paddingBottom: 36, paddingHorizontal: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start' },
  headerIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  headerSpacer: { width: 40, height: 40 },
  headerText: { flex: 1, alignItems: 'center' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  brand: { color: C.greenSoft, fontFamily: 'Tajawal-Medium', fontSize: 12.5, textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  headerName: { color: C.white, fontFamily: 'Tajawal-Bold', fontSize: 22, marginTop: 2, textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.greenBright },
  headerStatus: { color: 'rgba(255,255,255,0.88)', fontFamily: 'Tajawal-Medium', fontSize: 14.5, textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  ring: { position: 'absolute', backgroundColor: alpha('#FFFFFF', 0.5) },
  pip: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: C.navyLight,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
    elevation: 8,
  },
});

// Demo mode (test builds only): the phone's back camera stands in for the Meta glasses, so the
// call screens can be shown without glasses, a server or a second phone. Labelled "demo".
export function DemoGlassesVideo({ style }: { style?: StyleProp<ViewStyle> }) {
  // Required lazily so the call screens don't load the camera library unless demo mode is used.
  const { Camera, useCameraDevice, useCameraPermission } = require('react-native-vision-camera');
  const device = useCameraDevice('back');
  const { hasPermission, requestPermission } = useCameraPermission();
  useEffect(() => {
    if (!hasPermission) void requestPermission();
  }, [hasPermission, requestPermission]);
  if (!device || !hasPermission) return <View style={[{ backgroundColor: C.navyLight }, style]} />;
  return <Camera device={device} isActive style={style} resizeMode="cover" />;
}
