// Dev-only overlay: last event, confidence, round-trip latency, frames/min (CLAUDE.md).
// Collapsed to a one-line summary so it doesn't cover the camera; tap to expand.
import React, { useState } from 'react';
import { LayoutAnimation, Pressable, StyleSheet, Text, View } from 'react-native';
import type { AwarenessStats } from './awarenessController.ts';

// `top` lets the screen push the overlay below other badges (e.g. LIVE / MOCK while running).
export function DebugOverlay({ stats, top = 10 }: { stats: AwarenessStats; top?: number }) {
  const [open, setOpen] = useState(false);
  if (!__DEV__) return null;
  const event = stats.lastAnalysis?.events[0];
  const seconds = stats.lastRoundTripMs === null ? '-' : (stats.lastRoundTripMs / 1000).toFixed(1);
  const healthColor = stats.lastError ? '#ff8a80' : stats.proxy === 'ok' ? '#86efac' : '#a1a1aa';

  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen(!open);
  };

  return (
    <Pressable
      style={[styles.box, { top }]}
      onPress={toggle}
      accessibilityRole="button"
      accessibilityLabel="Developer statistics"
      accessibilityHint="Shows or hides latency and frame details"
    >
      <View style={styles.summary}>
        <View style={[styles.dot, { backgroundColor: healthColor }]} />
        <Text style={styles.line}>
          DEV · {seconds}s · {stats.framesPerMinute}/min{stats.mock ? ' · MOCK' : ''}
        </Text>
        <Text style={styles.chevron}>{open ? '▲' : '▼'}</Text>
      </View>
      {open ? (
        <View style={styles.details}>
          <Text style={styles.line}>
            proxy: {stats.proxy}
            {stats.mock ? ' (MOCK results)' : stats.model ? ` (${stats.model})` : ''}
          </Text>
          <Text style={styles.line}>
            last event: {event ? `${event.type} ${event.direction} ${event.distance}` : 'none'}
          </Text>
          <Text style={styles.line}>confidence: {event ? event.confidence.toFixed(2) : '-'}</Text>
          <Text style={styles.line}>
            round trip: {stats.lastRoundTripMs ?? '-'} ms (model {stats.lastUpstreamMs ?? '-'} ms)
          </Text>
          <Text style={styles.line}>frames/min: {stats.framesPerMinute}</Text>
          {stats.lastError ? <Text style={[styles.line, styles.error]}>error: {stats.lastError}</Text> : null}
          {stats.log.length ? <Text style={[styles.line, styles.logTitle]}>spoken (newest first):</Text> : null}
          {stats.log.slice(0, 6).map((entry) => (
            <Text key={`${entry.at}-${entry.text}`} style={styles.line} numberOfLines={1}>
              {new Date(entry.at).toLocaleTimeString([], { hour12: false })} {entry.priority[0].toUpperCase()}{' '}
              {entry.text}
              {entry.latencyMs !== undefined ? ` (${(entry.latencyMs / 1000).toFixed(1)}s)` : ''}
            </Text>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    position: 'absolute',
    top: 10,
    end: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.7)',
    maxWidth: '92%',
  },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  chevron: { color: '#a1a1aa', fontSize: 10, marginStart: 4 },
  details: { marginTop: 6 },
  line: { color: '#fff', fontSize: 12, fontFamily: 'monospace' },
  error: { color: '#ff8a80' },
  logTitle: { color: '#a1a1aa', marginTop: 4 },
});
