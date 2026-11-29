// Monochrome illustration of a pair of smart glasses (generic wayfarer shape, no brand marks).
// The frame is drawn in the text colour; lenses get a soft glass sheen; the capture-light dot on the
// right corner lights up when `lit`.
import React from 'react';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useDesign } from '../index.ts';

// Lens outline (left); the right lens is mirrored around x = 120.
const LENS = 'M18 26 H104 Q112 26 111 35 L106 66 Q103 84 86 84 H42 Q24 84 21 67 L15 36 Q14 26 18 26 Z';
const LENS_R = 'M222 26 H136 Q128 26 129 35 L134 66 Q137 84 154 84 H198 Q216 84 219 67 L225 36 Q226 26 222 26 Z';

export function GlassesArt({ width = 220, lit = false, dim = false }: { width?: number; lit?: boolean; dim?: boolean }) {
  const t = useDesign();
  const frame = t.color.text;
  const sheen = t.dark ? '#FFFFFF' : '#111114';
  return (
    <Svg width={width} height={(width * 100) / 240} viewBox="0 0 240 100" accessibilityElementsHidden importantForAccessibility="no">
      <Defs>
        <LinearGradient id="lens" x1="0" y1="0" x2="0.35" y2="1">
          <Stop offset="0" stopColor={sheen} stopOpacity={t.dark ? 0.22 : 0.16} />
          <Stop offset="0.55" stopColor={sheen} stopOpacity={t.dark ? 0.05 : 0.05} />
          <Stop offset="1" stopColor={sheen} stopOpacity={t.dark ? 0.12 : 0.1} />
        </LinearGradient>
      </Defs>
      {/* Temples (arms), seen slightly from the front */}
      <Path d="M14 30 L3 34" stroke={frame} strokeWidth={6} strokeLinecap="round" opacity={dim ? 0.5 : 0.8} />
      <Path d="M226 30 L237 34" stroke={frame} strokeWidth={6} strokeLinecap="round" opacity={dim ? 0.5 : 0.8} />
      {/* Lenses */}
      <Path d={LENS} fill="url(#lens)" />
      <Path d={LENS_R} fill="url(#lens)" />
      {/* Frame */}
      <Path d={LENS} fill="none" stroke={frame} strokeWidth={8} strokeLinejoin="round" opacity={dim ? 0.55 : 1} />
      <Path d={LENS_R} fill="none" stroke={frame} strokeWidth={8} strokeLinejoin="round" opacity={dim ? 0.55 : 1} />
      {/* Heavier brow line, like a wayfarer */}
      <Path d="M14 27 H106 M134 27 H226" stroke={frame} strokeWidth={11} strokeLinecap="round" opacity={dim ? 0.55 : 1} />
      {/* Bridge */}
      <Path d="M108 34 Q120 24 132 34" fill="none" stroke={frame} strokeWidth={7} strokeLinecap="round" opacity={dim ? 0.55 : 1} />
      {/* Camera (left corner) and capture light (right corner) */}
      <Circle cx={25} cy={27} r={3.6} fill={t.color.canvas} opacity={0.9} />
      <Circle cx={215} cy={27} r={3.2} fill={lit ? t.color.success : t.color.canvas} opacity={lit ? 1 : 0.9} />
      {/* Lens highlight strokes */}
      <Path d="M30 40 Q34 34 44 34" stroke={sheen} strokeWidth={3} strokeLinecap="round" opacity={t.dark ? 0.35 : 0.22} fill="none" />
      <Path d="M146 40 Q150 34 160 34" stroke={sheen} strokeWidth={3} strokeLinecap="round" opacity={t.dark ? 0.35 : 0.22} fill="none" />
    </Svg>
  );
}
