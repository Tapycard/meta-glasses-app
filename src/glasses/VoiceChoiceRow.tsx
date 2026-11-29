// "Voice: en-US · 1/9 — tap to change". Each tap switches to the next installed voice for the
// speech language, saves it and says a sample, so the wearer (or a helper) hears the difference.
// "Phone voice settings" opens Android's text-to-speech settings, where a better engine
// (Speech Services by Google) can be chosen when the phone's own engine only has accented voices.
import React, { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { ListRow } from '../design/components/index.ts';
import { updateSettings, useAmanSettings } from '../awareness/amanSettings.ts';
import { currentVoice, loadVoices, voice } from './voiceOut.ts';
import { nextVoice, voiceLabel, type TtsVoice, type VoiceLang } from './voicePick.ts';

type T = (key: string, opts?: object) => string;

const SAMPLE: Record<VoiceLang, string> = {
  en: "Hello, I'm Tapy. This is how I will sound.",
  ar: 'مرحبا، أنا تابي. هذا صوتي.',
};

export function VoiceChoiceRow({ t }: { t: T }) {
  const settings = useAmanSettings();
  const lang: VoiceLang = settings.speech === 'ar' ? 'ar' : 'en';
  const [voices, setVoices] = useState<TtsVoice[]>([]);
  useEffect(() => {
    void loadVoices().then(setVoices);
  }, []);
  const id = currentVoice(lang);

  const change = async () => {
    const list = voices.length ? voices : await loadVoices();
    const next = nextVoice(list, lang, currentVoice(lang));
    if (!next) return;
    await updateSettings(lang === 'ar' ? { voiceAr: next } : { voiceEn: next });
    void voice.say({ priority: 'system', source: 'glasses', lines: [{ text: SAMPLE[lang], lang }], dedupeKey: 'voice:sample' });
  };

  const openTtsSettings = () => {
    if (Platform.OS !== 'android') return;
    Linking.sendIntent('com.android.settings.TTS_SETTINGS').catch(() => Linking.openSettings());
  };

  return (
    <View>
      <ListRow
        icon="person-circle-outline"
        title={t('glassesUi.voice.title')}
        subtitle={t('glassesUi.voice.hint')}
        value={voiceLabel(voices, lang, id)}
        onPress={() => void change()}
        chevron={false}
      />
      {Platform.OS === 'android' ? (
        <ListRow icon="settings-outline" title={t('glassesUi.voice.phoneSettings')} subtitle={t('glassesUi.voice.phoneSettingsHint')} onPress={openTtsSettings} />
      ) : null}
    </View>
  );
}
