// Number that counts to its new value instead of jumping (battery %, steps…). Instant with Reduce
// Motion. Screen readers get the final value only.
//   <AnimatedNumber value={battery} suffix="%" variant="number" />
import React, { useEffect, useRef, useState } from 'react';
import { motion } from '../tokens.ts';
import { useMotion } from '../motion.ts';
import { AppText, type AppTextProps } from './AppText.tsx';

export function AnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  duration = motion.slow,
  ...text
}: Omit<AppTextProps, 'children'> & { value: number; decimals?: number; prefix?: string; suffix?: string; duration?: number }) {
  const { reduced } = useMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    if (reduced || !Number.isFinite(value)) {
      setShown(value);
      from.current = value;
      return;
    }
    const start = Date.now();
    const a = from.current;
    const tick = () => {
      const k = Math.min(1, (Date.now() - start) / duration);
      const eased = 1 - (1 - k) ** 3;
      const v = a + (value - a) * eased;
      setShown(v);
      if (k < 1) frame.current = requestAnimationFrame(tick);
      else from.current = value;
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
      from.current = value;
    };
  }, [value, reduced, duration]);

  const format = (v: number) => `${prefix}${v.toFixed(decimals)}${suffix}`;
  return (
    <AppText {...text} accessibilityLabel={format(value)}>
      {format(shown)}
    </AppText>
  );
}
