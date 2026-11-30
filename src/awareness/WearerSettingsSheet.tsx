// Family phone: change the glasses wearer's settings (language, voice, hands-free, automatic video,
// watch alert). The wearer is blind, so the family sets these; the wearer's phone picks them up
// within a few seconds and says what changed in the glasses (wearerSettingsSync.tsx).
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { AppText, ListRow, Segmented, Sheet, StatusPill, Toggle } from '../design/components/index.ts';
import { space, useDesign } from '../design/index.ts';
import { myName } from './call/callClient.ts';
import { DEFAULT_SETTINGS } from './amanSettings.ts';
import { remotePart, syncView, type RemoteRecord, type RemoteSettings } from './remoteSettings.ts';
import { getWearerSettings, setWearerSettings } from './wearerSettingsSync.tsx';

type T = (key: string, opts?: object) => string;
const POLL_MS = 4000;

export function WearerSettingsSheet({ watchId, name, visible, onClose, t }: { watchId: string; name: string; visible: boolean; onClose: () => void; t: T }) {
  const d = useDesign();
  const [record, setRecord] = useState<RemoteRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setRecord(await getWearerSettings(watchId));
      setError(null);
    } catch (e: any) {
      setError(String(e?.message) === 'not_on_server' ? t('glassesUi.remote.notOnServer') : t('glassesUi.remote.offline'));
    }
  }, [watchId, t]);

  useEffect(() => {
    if (!visible) return;
    void load();
    const id = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(id);
  }, [visible, load]);

  const values: RemoteSettings = { ...remotePart(DEFAULT_SETTINGS as any), ...(record?.settings ?? {}) } as RemoteSettings;

  const change = async (patch: Partial<RemoteSettings>) => {
    setSaving(true);
    setRecord((r) => ({ ...(r ?? { updatedAt: 0 }), settings: { ...(r?.settings ?? {}), ...patch } }) as RemoteRecord);
    try {
      setRecord(await setWearerSettings(watchId, patch, await myName()));
      setError(null);
    } catch (e: any) {
      setError(String(e?.message) === 'not_on_server' ? t('glassesUi.remote.notOnServer') : t('glassesUi.remote.saveFailed'));
      void load();
    } finally {
      setSaving(false);
    }
  };

  const sync = syncView(record);
  const pill =
    saving || sync === 'waiting'
      ? { tone: 'warning' as const, label: t('glassesUi.remote.waiting', { name }) }
      : sync === 'applied'
        ? { tone: 'success' as const, label: t('glassesUi.remote.applied', { name }) }
        : { tone: 'neutral' as const, label: t('glassesUi.remote.neverSeen', { name }) };

  const lang = values.speech;
  const voiceKey = lang === 'ar' ? 'voiceAr' : 'voiceEn';
  const voices = (record?.voices ?? []).filter((v) => v.lang === lang);
  const hair = <View style={{ height: 1, backgroundColor: d.color.hairline, marginVertical: space[2] }} />;

  return (
    <Sheet visible={visible} onClose={onClose} title={t('glassesUi.remote.title', { name })} closeLabel={t('common.close')}>
      <ScrollView contentContainerStyle={{ gap: space[3], paddingBottom: space[6] }}>
        <AppText variant="callout" tone="secondary">
          {t('glassesUi.remote.lead', { name })}
        </AppText>
        <StatusPill tone={pill.tone} label={pill.label} live={pill.tone === 'warning'} />
        {error ? (
          <AppText variant="callout" tone="warning" accessibilityLiveRegion="polite">
            {error}
          </AppText>
        ) : null}

        <AppText variant="callout" tone="secondary">
          {t('glassesUi.wearer.language')}
        </AppText>
        <Segmented
          label={t('glassesUi.wearer.language')}
          options={[
            { value: 'en', label: 'English' },
            { value: 'ar', label: 'العربية' },
          ]}
          value={lang}
          onChange={(v) => void change({ speech: v as 'en' | 'ar' })}
        />
        {hair}
        <ListRow icon="mic-outline" title={t('glassesUi.wearer.handsFree')} subtitle={t('glassesUi.wearer.handsFreeSub')} chevron={false}
          accessory={<Toggle label={t('glassesUi.wearer.handsFree')} value={values.handsFree} onValueChange={(v) => void change({ handsFree: v })} />} />
        <ListRow icon="videocam-outline" title={t('glassesUi.wearer.autoVideo')} subtitle={t('glassesUi.wearer.autoVideoSub')} chevron={false}
          accessory={<Toggle label={t('glassesUi.wearer.autoVideo')} value={values.autoVideo} onValueChange={(v) => void change({ autoVideo: v })} />} />
        <ListRow icon="watch-outline" title={t('glassesUi.wearer.ringWatch')} chevron={false}
          accessory={<Toggle label={t('glassesUi.wearer.ringWatch')} value={values.watchAlert} onValueChange={(v) => void change({ watchAlert: v })} />} />
        {hair}

        <AppText variant="callout" tone="secondary">
          {t('glassesUi.voice.title')}
        </AppText>
        <AppText variant="caption" tone="tertiary">
          {t('glassesUi.remote.voiceHint', { name })}
        </AppText>
        <ListRow icon={values[voiceKey] ? 'ellipse-outline' : 'checkmark-circle'} title={t('glassesUi.remote.voiceAuto')} chevron={false}
          onPress={() => void change({ [voiceKey]: null } as Partial<RemoteSettings>)} />
        {voices.length === 0 ? (
          <AppText variant="caption" tone="tertiary">
            {t('glassesUi.remote.noVoices', { name })}
          </AppText>
        ) : (
          voices.map((v) => (
            <ListRow key={v.id} icon={values[voiceKey] === v.id ? 'checkmark-circle' : 'ellipse-outline'} title={v.label} chevron={false}
              onPress={() => void change({ [voiceKey]: v.id } as Partial<RemoteSettings>)} />
          ))
        )}
      </ScrollView>
    </Sheet>
  );
}
