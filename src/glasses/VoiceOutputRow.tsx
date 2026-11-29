// "Voice plays on: Glasses / Phone speaker". Every spoken line goes to the phone's current audio
// output (voiceOut.ts); this row makes the phone-speaker fallback visible, with the fix.
import React, { useEffect, useState } from 'react';
import { getAudioOutput, type AudioOutput } from '../../modules/tapy-glasses';
import { ListRow } from '../design/components/index.ts';

type T = (key: string, opts?: object) => string;

const POLL_MS = 3000;

export function VoiceOutputRow({ t, glassesConnected }: { t: T; glassesConnected: boolean }) {
  const [out, setOut] = useState<AudioOutput>(getAudioOutput);
  useEffect(() => {
    const id = setInterval(() => setOut(getAudioOutput()), POLL_MS);
    return () => clearInterval(id);
  }, []);
  const value =
    out.route === 'bluetooth'
      ? out.name || t('glassesUi.audio.bluetooth')
      : out.route === 'wired'
        ? t('glassesUi.audio.wired')
        : t('glassesUi.audio.phone');
  // Glasses connected to Tapy but not as the phone's Bluetooth audio: say how to fix it.
  const subtitle = out.route === 'phone' && glassesConnected ? t('glassesUi.audio.fixHint') : t('glassesUi.audio.hint');
  return (
    <ListRow
      icon={out.route === 'phone' ? 'phone-portrait-outline' : 'volume-high-outline'}
      title={t('glassesUi.audio.title')}
      subtitle={subtitle}
      value={value}
      chevron={false}
    />
  );
}
