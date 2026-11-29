// Toast look for react-native-toast-message (already used app-wide through AppDialog's toastConfig).
// Monochrome card; the status colour shows only in the small icon. Wire it in with:
//   <Toast config={tapyToastConfig} />
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesign } from '../index.ts';
import { radius, space } from '../tokens.ts';
import { AppText } from './AppText.tsx';

type Tone = 'success' | 'error' | 'info' | 'warning';

export function ToastCard({ tone = 'info', title, message }: { tone?: Tone; title?: string; message?: string }) {
  const t = useDesign();
  const icon = tone === 'success' ? 'checkmark-circle' : tone === 'error' ? 'alert-circle' : tone === 'warning' ? 'warning' : 'information-circle';
  const color = tone === 'success' ? t.color.success : tone === 'error' ? t.color.danger : tone === 'warning' ? t.color.warning : t.color.text;
  return (
    <View
      style={[styles.card, { backgroundColor: t.dark ? t.color.surfaceRaised : t.color.surface, borderColor: t.color.hairline }, t.elevation.high]}
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      accessibilityLabel={[title, message].filter(Boolean).join('. ')}
    >
      <Ionicons name={icon} size={24} color={color} />
      <View style={styles.texts}>
        {title ? (
          <AppText variant="bodyStrong" numberOfLines={2} style={styles.pad}>
            {title}
          </AppText>
        ) : null}
        {message ? (
          <AppText variant="callout" tone="secondary" numberOfLines={3}>
            {message}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const render = (tone: Tone) =>
  // eslint-disable-next-line react/display-name
  ({ text1, text2 }: { text1?: string; text2?: string }) => <ToastCard tone={tone} title={text1} message={text2} />;

export const tapyToastConfig = {
  success: render('success'),
  error: render('error'),
  info: render('info'),
  warning: render('warning'),
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    marginHorizontal: space[4],
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
  },
  texts: { flex: 1, gap: 2 },
  pad: { paddingTop: 2 },
});
