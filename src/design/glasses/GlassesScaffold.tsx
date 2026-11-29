// Everything in the glasses section renders in the dark theme (like Meta's own app), whatever the
// rest of Tapy uses. GlassesScaffold = dark scope + status bar + large header + scroll + offline banner.
import React, { useContext } from 'react';
import { ScrollView, StatusBar, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
// @ts-ignore: plain JS context module
import { ThemeContext } from '../../../context/ThemeContext';
import { darkTheme, gutter, space } from '../index.ts';
import { AppText } from '../components/AppText.tsx';
import { IconButton } from '../components/IconButton.tsx';
import { OfflineBanner } from '../components/OfflineBanner.tsx';

export function DarkScope({ children }: { children: React.ReactNode }) {
  const ctx = (useContext(ThemeContext) as object | undefined) ?? {};
  return <ThemeContext.Provider value={{ ...ctx, design: darkTheme }}>{children}</ThemeContext.Provider>;
}

export function GlassesScaffold({
  title,
  eyebrow,
  onBack,
  backLabel = 'Back',
  right,
  children,
  bottomInset = 0,
  scrollProps,
}: {
  title: string;
  eyebrow?: string;
  onBack?: () => void;
  backLabel?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  bottomInset?: number; // extra room for the floating tab bar
  scrollProps?: ScrollViewProps;
}) {
  const insets = useSafeAreaInsets();
  return (
    <DarkScope>
      <View style={[styles.screen, { backgroundColor: darkTheme.color.canvas }]}>
        <StatusBar barStyle="light-content" backgroundColor={darkTheme.color.canvas} />
        <ScrollView
          {...scrollProps}
          contentContainerStyle={{ paddingTop: insets.top + space[2], paddingBottom: insets.bottom + bottomInset + space[8], paddingHorizontal: gutter }}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            {onBack ? <IconButton icon="chevron-back" label={backLabel} onPress={onBack} variant="filled" /> : null}
            <View style={{ flex: 1 }}>
              {eyebrow ? (
                <AppText variant="label" tone="tertiary">
                  {eyebrow}
                </AppText>
              ) : null}
              <AppText variant="title" accessibilityRole="header" numberOfLines={1}>
                {title}
              </AppText>
            </View>
            {right}
          </View>
          {children}
        </ScrollView>
        <OfflineBanner />
      </View>
    </DarkScope>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space[3], marginBottom: space[4], minHeight: 48 },
});
