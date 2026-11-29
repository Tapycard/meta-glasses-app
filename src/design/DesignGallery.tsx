// Component gallery: every design-system component in every state, for review and screenshots.
// Reachable only in test/dev builds (Settings → "Design system (test build)").
// The light / dark switch at the top only affects this screen.
import React, { useEffect, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeContext } from '../../context/ThemeContext';
import { darkTheme, lightTheme, space, gutter } from './index.ts';
import {
  AnimatedNumber,
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  ListRow,
  OfflineState,
  ProgressSteps,
  Segmented,
  Sheet,
  SkeletonCard,
  SkeletonText,
  StatusPill,
  ToastCard,
  Toggle,
} from './components/index.ts';

export function DesignGallery({ navigation }: any) {
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const theme = mode === 'dark' ? darkTheme : lightTheme;
  return (
    // Local override so the whole gallery renders in the chosen mode.
    <ThemeContext.Provider value={{ design: theme, theme: { dark: theme.dark, colors: {} }, isDarkMode: theme.dark }}>
      <Gallery mode={mode} setMode={setMode} onBack={() => navigation.goBack()} navigation={navigation} />
    </ThemeContext.Provider>
  );
}

function Gallery({ mode, setMode, onBack, navigation }: { mode: 'light' | 'dark'; setMode: (m: 'light' | 'dark') => void; onBack: () => void; navigation: any }) {
  const t = mode === 'dark' ? darkTheme : lightTheme;
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(1);
  const [on, setOn] = useState(true);
  const [lang, setLang] = useState<'en' | 'ar'>('en');
  const [sheet, setSheet] = useState(false);
  const [battery, setBattery] = useState(76);
  const [statusIdx, setStatusIdx] = useState(0);
  const statuses = [
    { tone: 'success' as const, label: 'Online', detail: '76% · 2 min ago', live: true },
    { tone: 'neutral' as const, label: 'Checking…', detail: undefined, live: false },
    { tone: 'warning' as const, label: 'Battery low', detail: '14%', live: false },
    { tone: 'danger' as const, label: 'Offline', detail: 'since 10:42', live: false },
  ];
  const s = statuses[statusIdx];

  useEffect(() => {
    const id = setInterval(() => setBattery((b) => (b <= 20 ? 92 : b - 9)), 2500);
    return () => clearInterval(id);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: t.color.canvas }}>
      <StatusBar barStyle={t.dark ? 'light-content' : 'dark-content'} />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space[2], paddingBottom: insets.bottom + space[12], paddingHorizontal: gutter, gap: space[6] }}>
        <View style={styles.top}>
          <IconButton icon="chevron-back" label="Back" onPress={onBack} variant="filled" />
          <AppText variant="title" accessibilityRole="header" style={{ flex: 1 }}>
            Design system
          </AppText>
        </View>
        <Segmented label="Theme" options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} value={mode} onChange={setMode} />

        <Section title="TYPE">
          <AppText variant="display">Sara is safe</AppText>
          <AppText variant="title">At Home · 2 min ago</AppText>
          <AppText variant="headline">Glasses connected</AppText>
          <AppText variant="body">Body text is 16 pt with generous line height for Arabic.</AppText>
          <AppText variant="callout" tone="secondary">Callout, secondary text.</AppText>
          <AppText variant="caption" tone="tertiary">Caption, the smallest size (13).</AppText>
          <AppText variant="body">سارة بخير في البيت · قبل دقيقتين</AppText>
        </Section>

        <Section title="BUTTONS">
          <Button title="Open live view" icon="videocam-outline" onPress={() => {}} />
          <Button variant="secondary" title="Not now" onPress={() => {}} />
          <Button variant="ghost" title="Get help" onPress={() => {}} />
          <Button variant="danger" title="Remove watch" icon="trash-outline" onPress={() => {}} />
          <Button title="Saving…" loading onPress={() => {}} />
          <Button title="Disabled" disabled onPress={() => {}} />
          <View style={styles.row}>
            <IconButton icon="settings-outline" label="Settings" onPress={() => {}} />
            <IconButton icon="call-outline" label="Call" variant="filled" onPress={() => {}} />
            <IconButton icon="share-outline" label="Share" variant="glass" onPress={() => {}} />
          </View>
        </Section>

        <Section title="STATUS (tap to change)">
          <Card onPress={() => setStatusIdx((i) => (i + 1) % statuses.length)} accessibilityLabel="Change status example">
            <View style={{ gap: space[3] }}>
              <StatusPill tone={s.tone} label={s.label} detail={s.detail} live={s.live} />
              <StatusPill tone="success" label="Glasses" detail="worn · 82%" size="sm" />
              <View style={styles.row}>
                <AnimatedNumber value={battery} suffix="%" variant="number" />
                <AppText variant="callout" tone="secondary">watch battery (animates)</AppText>
              </View>
            </View>
          </Card>
        </Section>

        <Section title="PROGRESS STEPS (tap Next)">
          <Card>
            <View style={{ gap: space[4] }}>
              <ProgressSteps steps={['Open Meta AI', 'Approve', 'Back in Tapy', 'Ready']} current={step % 4} done={step % 5 === 4} />
              <Button variant="secondary" title="Next step" onPress={() => setStep((x) => (x + 1) % 5)} />
            </View>
          </Card>
        </Section>

        <Section title="CONTROLS">
          <Card padding={space[2]}>
            <View style={{ paddingHorizontal: space[2] }}>
              <ListRow icon="notifications-outline" title="Hear alerts on my glasses" subtitle="SOS, fall and zone alerts" accessory={<Toggle value={on} onValueChange={setOn} label="Hear alerts on my glasses" />} chevron={false} />
              <View style={[styles.hair, { backgroundColor: t.color.hairline }]} />
              <ListRow icon="watch-outline" title="Sara’s watch" value="Online" onPress={() => setSheet(true)} />
              <View style={[styles.hair, { backgroundColor: t.color.hairline }]} />
              <ListRow icon="trash-outline" title="Remove this watch" destructive onPress={() => {}} />
            </View>
          </Card>
          <Segmented label="Spoken language" options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }]} value={lang} onChange={setLang} />
        </Section>

        <Section title="LOADING">
          <SkeletonCard />
          <Card>
            <SkeletonText lines={3} />
          </Card>
        </Section>

        <Section title="EMPTY · ERROR · OFFLINE">
          <Card>
            <EmptyState icon="watch-outline" title="No watch yet" body="Add a Tapy watch to see where your family member is." action={{ label: 'Add a watch', onPress: () => {} }} compact />
          </Card>
          <Card>
            <ErrorState title="Couldn’t load the location" body="The server didn’t answer. Your watch is fine." onRetry={() => {}} help={{ label: 'Get help', onPress: () => {} }} compact />
          </Card>
          <Card>
            <OfflineState onRetry={() => {}} compact />
          </Card>
        </Section>

        <Section title="CALL SCREENS (demo, no real call)">
          <Button variant="secondary" icon="glasses-outline" title="Wearer: family call (demo)" onPress={() => navigation.navigate('GlassesCallScreen', { demo: true })} />
          <Button
            variant="secondary"
            icon="videocam-outline"
            title="Wearer: family calls you (demo)"
            onPress={() =>
              navigation.navigate('GlassesCallScreen', {
                demo: true,
                answer: { callId: 'demo', watchId: 'demo', callerName: 'Family', to: 'wearer', state: 'ringing', startedAt: 0 },
              })
            }
          />
          <Button
            variant="secondary"
            icon="videocam-outline"
            title="Family: incoming call (demo)"
            onPress={() => navigation.navigate('IncomingCallScreen', { demo: true, call: { callId: 'demo', watchId: 'demo', callerName: 'Rawda', state: 'ringing', startedAt: 0 } })}
          />
        </Section>

        <Section title="TOAST">
          <ToastCard tone="success" title="Watch added" message="Sara’s watch is online." />
          <ToastCard tone="error" title="Couldn’t save" message="Check your connection and try again." />
        </Section>
      </ScrollView>

      <Sheet visible={sheet} onClose={() => setSheet(false)} title="Sara’s watch">
        <View style={{ gap: space[3] }}>
          <StatusPill tone="success" label="Online" detail="76% · 2 min ago" live />
          <AppText variant="callout" tone="secondary">A bottom sheet springs up; tap outside or Close to dismiss.</AppText>
          <Button title="Open live view" icon="videocam-outline" onPress={() => setSheet(false)} />
        </View>
      </Sheet>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space[3] }}>
      <AppText variant="label" tone="tertiary" accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  hair: { height: StyleSheet.hairlineWidth, marginStart: 48 },
});
