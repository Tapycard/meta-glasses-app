// The glasses connection experience, in one card:
//   hero (glow / ripples / success burst) → status pill → one human sentence → step indicator →
//   ONE primary action (connect / try again / get Meta AI / update) → "How connecting works" sheet.
//   Refresh status: a real check of the glasses session (linkManager.refresh), also pull-to-refresh.
// Also: the persistent ConnectionPill, glasses battery + worn chips, and screen-reader announcements
// for "Glasses connected", "Glasses disconnected" and "Battery low".
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Linking, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesign, space, radius } from '../index.ts';
import { AppText, Button, Card, ProgressSteps, Sheet, StatusPill } from '../components/index.ts';
import { BatteryRing } from './BatteryRing.tsx';
import { GlassesHero } from './GlassesHero.tsx';
import { CONNECT_STEPS, announcement, type GlassesStatusView } from './glassesStatus.ts';

type T = (key: string, opts?: object) => string;

const META_AI_STORE = 'market://details?id=com.facebook.stella';
const META_AI_WEB = 'https://play.google.com/store/apps/details?id=com.facebook.stella';

export function openMetaAiStore() {
  Linking.openURL(META_AI_STORE).catch(() => Linking.openURL(META_AI_WEB).catch(() => {}));
}

export function stepLabels(t: T) {
  return Array.from({ length: CONNECT_STEPS }, (_, i) => t(`glassesUi.steps.${i}`));
}

// "Worn · 78% · Charging" etc. (no made-up values: unknown parts are left out).
export function statusDetail(view: GlassesStatusView, t: T): string | undefined {
  if (view.key !== 'connected') return undefined;
  const parts = [
    view.worn === null ? null : view.worn ? t('glassesUi.worn') : t('glassesUi.notWorn'),
    view.battery !== null ? `${view.battery}%` : null,
    view.charging ? t('glassesUi.charging') : null,
    view.warm ? t('glassesUi.warm') : null,
  ];
  return parts.filter(Boolean).join(' · ') || undefined;
}

export function ConnectionPill({ view, t, size = 'md' }: { view: GlassesStatusView; t: T; size?: 'sm' | 'md' }) {
  return <StatusPill tone={view.tone} label={t(`glassesUi.state.${view.key}.label`)} detail={statusDetail(view, t)} live={view.live} size={size} />;
}

// Speaks connection changes once (TalkBack / VoiceOver).
export function useGlassesAnnouncements(view: GlassesStatusView, t: T) {
  const prev = useRef<GlassesStatusView | null>(null);
  useEffect(() => {
    const what = announcement(prev.current, view);
    prev.current = view;
    if (!what) return;
    AccessibilityInfo.announceForAccessibility(
      what === 'lowBattery' ? t('glassesUi.announce.lowBattery', { percent: view.battery ?? 0 }) : t(`glassesUi.announce.${what}`),
    );
  }, [view, t]);
}

export function ConnectCard({
  view,
  t,
  busy = false,
  onAction,
  heroSize = 300,
  showSteps = true,
  showBattery = true,
  onRefresh,
  refreshing = false,
}: {
  view: GlassesStatusView;
  t: T;
  busy?: boolean;
  onAction: (action: NonNullable<GlassesStatusView['action']>) => void;
  heroSize?: number;
  showSteps?: boolean;
  showBattery?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const d = useDesign();
  const [how, setHow] = useState(false);
  useGlassesAnnouncements(view, t);

  const hint =
    view.key === 'connected'
      ? view.lowBattery
        ? t('glassesUi.lowBatteryHint')
        : view.warm
          ? t('glassesUi.warmHint')
          : ''
      : view.action === 'refresh' && view.linkReason
        ? linkReasonText(view.linkReason, t)
        : t(`glassesUi.state.${view.key}.hint`);
  const canRefresh = !!onRefresh && view.action !== 'refresh' && REFRESHABLE.has(view.key);
  const flow = showSteps && view.key !== 'connected' && view.key !== 'simulated' && view.key !== 'disconnecting';

  return (
    <Card padding={space[5]} radiusSize="xl" elevation="mid" style={styles.card}>
      <View style={styles.heroWrap}>
        <GlassesHero mode={busy && view.hero === 'idle' ? 'waiting' : view.hero} size={heroSize} />
      </View>

      <View style={styles.center}>
        <View>
          <ConnectionPill view={view} t={t} />
        </View>
        {hint ? (
          <AppText variant="callout" tone="secondary" align="center" style={styles.hint} accessibilityLiveRegion="polite">
            {hint}
          </AppText>
        ) : null}
      </View>

      {view.key === 'connected' && showBattery ? (
        <View style={styles.facts}>
          <BatteryRing percent={view.battery} charging={view.charging} label={t('glassesUi.battery')} />
          <Fact icon={view.worn ? 'eye-outline' : 'eye-off-outline'} label={view.worn === null ? '–' : view.worn ? t('glassesUi.worn') : t('glassesUi.notWorn')} />
          <Fact icon="thermometer-outline" label={view.warm ? t('glassesUi.warm') : t('glassesUi.settings.normal')} warn={view.warm} />
        </View>
      ) : null}

      {flow ? (
        <View style={[styles.flow, { borderTopColor: d.color.hairline }]}>
          <ProgressSteps steps={stepLabels(t)} current={view.step} />
        </View>
      ) : null}

      {view.action ? (
        <View style={styles.actions}>
          <Button
            title={t(`glassesUi.action.${view.action}`)}
            icon={view.action === 'install_meta_ai' || view.action === 'update' ? 'open-outline' : view.action === 'retry' || view.action === 'refresh' ? 'refresh' : 'link-outline'}
            loading={busy || (view.action === 'refresh' && refreshing)}
            size="lg"
            onPress={() => onAction(view.action!)}
          />
          {flow ? <Button variant="ghost" title={t('glassesUi.howTitle')} onPress={() => setHow(true)} haptic={false} /> : null}
        </View>
      ) : null}

      {canRefresh ? (
        <View style={view.action ? undefined : styles.actions}>
          <Button
            variant="ghost"
            icon="refresh"
            title={refreshing ? t('glassesUi.link.checking') : t('glassesUi.link.refresh')}
            accessibilityLabel={t('glassesUi.link.refreshA11y')}
            loading={refreshing}
            onPress={onRefresh}
            haptic={false}
          />
        </View>
      ) : null}

      <Sheet visible={how} onClose={() => setHow(false)} title={t('glassesUi.howTitle')} closeLabel={t('common.close')}>
        <View style={{ gap: space[4], paddingBottom: space[2] }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={styles.howRow}>
              <View style={[styles.howNum, { backgroundColor: d.color.secondary }]}>
                <AppText variant="bodyStrong" style={{ paddingTop: 2 }}>
                  {i + 1}
                </AppText>
              </View>
              <AppText variant="body" style={{ flex: 1 }}>
                {t(`glassesUi.how.${i}`)}
              </AppText>
            </View>
          ))}
          <AppText variant="caption" tone="tertiary">
            {t('glassesUi.howFooter')}
          </AppText>
        </View>
      </Sheet>
    </Card>
  );
}

// States where checking the session again can tell the user something new.
const REFRESHABLE = new Set<GlassesStatusView['key']>(['connected', 'connecting', 'not_nearby', 'error', 'update']);

// A DAT session error in plain words (unknown codes get a general sentence).
export function linkReasonText(code: string, t: T): string {
  const known = ['DEVICE_DISCONNECTED', 'NO_ELIGIBLE_DEVICE', 'SESSION_ENDED_BY_DEVICE', 'CAPABILITY_DENIED', 'DAT_APP_ON_THE_GLASSES_UPDATE_REQUIRED', 'INSUFFICIENT_SDK_VERSION', 'DWA_UNAVAILABLE', 'THERMAL_CRITICAL', 'THERMAL_EMERGENCY', 'BATTERY_CRITICAL', 'NOT_INITIALIZED'];
  return t(`glassesUi.link.reason.${known.includes(code) ? code : 'OTHER'}`);
}

function Fact({ icon, label, warn }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; warn?: boolean }) {
  const d = useDesign();
  const color = warn ? d.color.warning : d.color.text;
  return (
    <View style={styles.fact} accessible accessibilityRole="text" accessibilityLabel={label}>
      <View style={[styles.factIcon, { backgroundColor: warn ? d.color.warningSoft : d.color.surfaceSunken }]}>
        <Ionicons name={icon} size={26} color={color} />
      </View>
      <AppText variant="caption" tone={warn ? 'warning' : 'secondary'}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'stretch' },
  heroWrap: { alignItems: 'center', marginTop: -space[2] },
  center: { alignItems: 'center', gap: space[3] },
  hint: { maxWidth: 320 },
  facts: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-start', marginTop: space[5] },
  fact: { alignItems: 'center', gap: 6 },
  factIcon: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  flow: { marginTop: space[5], paddingTop: space[4], borderTopWidth: StyleSheet.hairlineWidth },
  actions: { marginTop: space[5], gap: space[1] },
  howRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  howNum: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
