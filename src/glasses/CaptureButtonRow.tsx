// "Capture button: Ready / Not enabled". The button comes from Meta's Inputs capability
// (experimental), which needs Inputs enabled for Tapy in the Wearables Developer Center.
import React from 'react';
import { useInputsState } from '../../modules/tapy-glasses';
import { ListRow } from '../design/components/index.ts';

type T = (key: string, opts?: object) => string;

export function CaptureButtonRow({ t }: { t: T }) {
  const s = useInputsState();
  const notEnabled = s.errorCode === 'PERMISSION_DENIED';
  const value = notEnabled
    ? t('glassesUi.capture.notEnabled')
    : s.state === 'ACTIVE'
      ? t('glassesUi.capture.ready')
      : s.state === 'ACTIVATING'
        ? t('glassesUi.capture.starting')
        : t('glassesUi.capture.off');
  const subtitle = notEnabled
    ? t('glassesUi.capture.notEnabledHint')
    : s.state === 'ACTIVE'
      ? t('glassesUi.capture.hint')
      : s.error ?? t('glassesUi.capture.offHint');
  return <ListRow icon="radio-button-on-outline" title={t('glassesUi.capture.title')} subtitle={subtitle} value={value} chevron={false} />;
}
