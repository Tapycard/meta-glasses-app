import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet } from "react-native";

// True when the user has turned on "Remove animations" (Android) / "Reduce Motion" (iOS).
// Decorative loops (pulses, sweeps) should stop when this is on.
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => subscription?.remove?.();
  }, []);

  return reduced;
}

// Calm, healthcare-appropriate motion: short durations, eased curves, no bounce.
export const MOTION = {
  enter: 420,
  stagger: 45,
  easing: Easing.out(Easing.cubic),
};

// Fades and rises content into place. `delay` lets lists reveal in sequence.
export function FadeInView({ delay = 0, offset = 14, style, children, ...rest }) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: MOTION.enter,
      delay,
      easing: MOTION.easing,
      useNativeDriver: true,
    }).start();
  }, [progress, delay]);

  return (
    <Animated.View
      {...rest}
      style={[
        style,
        {
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [offset, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

// Layout props that must sit on the touchable itself so it sizes correctly in rows
const OUTER_KEYS = [
  "flex", "flexGrow", "flexShrink", "flexBasis", "width", "minWidth", "maxWidth", "alignSelf",
  "margin", "marginTop", "marginBottom", "marginLeft", "marginRight",
  "marginHorizontal", "marginVertical", "marginStart", "marginEnd", "position", "zIndex",
  "top", "bottom", "left", "right", "start", "end",
];

const splitStyle = (style) => {
  const flat = StyleSheet.flatten(style) || {};
  const outer = {};
  const inner = {};
  Object.keys(flat).forEach((k) => {
    if (OUTER_KEYS.includes(k)) outer[k] = flat[k];
    else inner[k] = flat[k];
  });
  // Let the visual content fill the touchable when it is sized by the parent
  if (outer.flex != null || outer.width != null || outer.flexGrow != null) inner.flexGrow = 1;
  return { outer, inner };
};

// Pressable that gently shrinks while pressed.
export function PressableScale({ style, children, scaleTo = 0.96, disabled, ...rest }) {
  const scale = useRef(new Animated.Value(1)).current;
  const { outer, inner } = splitStyle(style);

  const animate = (toValue) =>
    Animated.timing(scale, {
      toValue,
      duration: 120,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();

  return (
    <Pressable
      {...rest}
      style={outer}
      disabled={disabled}
      onPressIn={(e) => {
        animate(scaleTo);
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        animate(1);
        rest.onPressOut?.(e);
      }}
    >
      <Animated.View style={[inner, { transform: [{ scale }] }, disabled && { opacity: 0.45 }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

// Looping 0 -> 1 value for "breathing" and pulse effects.
export function useLoop(duration = 1800, active = true) {
  const value = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) {
      value.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(value, {
        toValue: 1,
        duration,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [value, duration, active]);

  return value;
}

// Expanding, fading ring - used for "live" indicators.
export function PulseRing({ size, color, active = true, duration = 1800, style }) {
  const loop = useLoop(duration, active);
  if (!active) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          opacity: loop.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
          transform: [{ scale: loop.interpolate({ inputRange: [0, 1], outputRange: [1, 2.4] }) }],
        },
        style,
      ]}
    />
  );
}
