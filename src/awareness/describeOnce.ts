// Capture button, short press (outside a call): describe the surroundings, spoken in the glasses.
//   earcon + "Looking." → camera on (only if it was off) → one fresh picture → camera off again
//   (battery) → our proxy's describe service → one or two short sentences (≤ 25 words; steps, stairs,
//   doors, traffic, obstacles first; signs read; people never identified).
// Pressing again refreshes the description; a press while one is on its way says "Still looking."
// Every failure is spoken (CLAUDE.md: never silent). The picture is kept in memory only and is
// sent only because the wearer pressed the button.
import NetInfo from '@react-native-community/netinfo';
import {
  capturePhoto,
  checkCameraPermission,
  getCameraState,
  getLatestFrame,
  requestCameraPermission,
  startCamera,
  stopCamera,
} from '../../modules/tapy-glasses';
import { diag } from '../glasses/diag.ts';
import { voice, type VoiceLine } from '../glasses/voiceOut.ts';
import { getSettings, loadSettings } from './amanSettings.ts';
import { describeLines, FRAME_WAIT_MS, type DescribeOutcome } from './describeOutcome.ts';
import { PHRASES } from './phrases.en.ts';
import { PHRASES_AR } from './phrases.ar.ts';
import { canSimulateGlasses, ensureGlassesOrSimulate, glassesReady } from './simulatedGlasses.ts';
import { describeFrame } from './visionClient.ts';

const FAILURE_PHRASE = {
  busy: 'stillLooking',
  noGlasses: 'noGlasses',
  noCamera: 'noCamera',
  offline: 'describeOffline',
  failed: 'describeFailed',
} as const;

let busy = false;

function langsOf(speech: 'en' | 'ar' | 'both'): Array<'en' | 'ar'> {
  return speech === 'both' ? ['en', 'ar'] : [speech];
}

function speak(outcome: DescribeOutcome, speech: 'en' | 'ar' | 'both') {
  const lines: VoiceLine[] = describeLines(outcome, speech).flatMap((l) =>
    l.key === 'scene'
      ? [{ text: l.text, lang: l.lang }]
      : langsOf(speech).map((lang) => ({ lang, text: (lang === 'ar' ? PHRASES_AR : PHRASES)[FAILURE_PHRASE[l.key]] })),
  );
  diag('[describe]', outcome.kind, lines.map((l) => l.text).join(' / '));
  void voice.say({ priority: 'system', source: 'glasses', lines, dedupeKey: outcome.kind === 'busy' ? 'describe:busy' : undefined });
}

async function waitForFrame(): Promise<string | null> {
  const deadline = Date.now() + FRAME_WAIT_MS;
  while (Date.now() < deadline) {
    const frame = await getLatestFrame(88, 1500).catch(() => null);
    if (frame?.jpegBase64) return frame.jpegBase64;
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
}

// One fresh picture from the glasses (camera on just for it unless Awareness already has it on).
// Shared with the conversation (talk.ts). Never stores the picture.
export async function captureOneFrame(): Promise<{ jpeg: string } | { fail: 'offline' | 'noGlasses' | 'noCamera' }> {
  const net = await NetInfo.fetch().catch(() => null);
  if (net && net.isConnected === false) return { fail: 'offline' };
  if (!glassesReady()) {
    if (!canSimulateGlasses()) return { fail: 'noGlasses' };
    await ensureGlassesOrSimulate(); // test builds: the phone camera stands in for the glasses
  }
  let startedHere = false;
  try {
    if (getCameraState().stream === 'STOPPED') {
      let permission = await checkCameraPermission();
      if (permission !== 'granted') permission = await requestCameraPermission();
      if (permission !== 'granted') return { fail: 'noCamera' };
      await startCamera(7);
      startedHere = true;
    }
    const jpeg = await waitForFrame(); // also proves the stream is running
    if (!jpeg) return { fail: 'noCamera' };
    // Sharper still photo (about 1024 px instead of the 360×640 video frame): more detail, signs
    // and labels readable. Falls back to the video frame when the glasses cannot take one.
    const photo = await capturePhoto(1024, 85).catch((e) => ({ error: String(e?.message ?? e) }));
    if ('jpegBase64' in photo && photo.jpegBase64) {
      diag('[describe] photo', `${photo.width}x${photo.height}`, `${photo.ms} ms`);
      return { jpeg: photo.jpegBase64 };
    }
    diag('[describe] photo unavailable, using video frame:', 'error' in photo ? photo.error : '?');
    return { jpeg };
  } finally {
    if (startedHere) await stopCamera().catch(() => {});
  }
}

export async function describeSurroundings(): Promise<void> {
  const settings = await loadSettings().catch(() => getSettings());
  const speech = settings.speech;
  if (busy) return speak({ kind: 'busy' }, speech);
  busy = true;
  try {
    // Confirmation first: the wearer knows the press worked.
    void voice.earcon('aware');
    void voice.say({ priority: 'system', source: 'glasses', lines: langsOf(speech).map((lang) => ({ lang, text: (lang === 'ar' ? PHRASES_AR : PHRASES).looking })) });

    const shot = await captureOneFrame();
    if ('fail' in shot) return speak({ kind: shot.fail }, speech);
    const jpeg = shot.jpeg;

    const result = await describeFrame(jpeg, speech, 8000);
    diag('[describe] service', result.ok ? `ok ${result.roundTripMs} ms (${result.provider})` : `failed: ${result.message}`);
    if (!result.ok) return speak({ kind: 'failed' }, speech);
    speak({ kind: 'scene', en: result.en || null, ar: result.ar ?? null }, speech);
  } catch (error: any) {
    diag('[describe] error', error?.message ?? String(error));
    speak({ kind: 'failed' }, speech);
  } finally {
    busy = false;
  }
}
