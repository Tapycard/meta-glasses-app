// One-shot speech recognition (CLAUDE.md: on-device first). While glasses are connected they are
// the phone's Bluetooth headset, so the microphone is the glasses mic; otherwise the phone mic.
// On-device only by default: no audio leaves the phone. The brief's cloud fallback must go through
// our backend proxy, which does not exist yet, so network recognition stays off unless the caller
// explicitly allows it (test builds only, after the user agrees to Google processing the audio).
//
// Do NOT use the library's exported addSpeechRecognitionListener: it is
// `ExpoSpeechRecognitionModule.addListener` copied off the module, so calling it loses `this` and
// the native event emitter dereferences null (SIGSEGV in expo-modules-core on a Galaxy A32, 5 Nov).
// Always call addListener on the module itself, as `on()` below does.
// We also don't ask for the installed locales; we try to listen and, if the phone lacks that
// variant, try the next one (the A32 has on-device en-GB, not en-US).
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import type { ExpoSpeechRecognitionNativeEventMap } from 'expo-speech-recognition';
import type { GlassesLanguage } from '../composer';

function on<K extends keyof ExpoSpeechRecognitionNativeEventMap>(
  event: K,
  listener: (event: ExpoSpeechRecognitionNativeEventMap[K]) => void,
) {
  return ExpoSpeechRecognitionModule.addListener(event, listener as any);
}

export const RECOGNIZER_LOCALE: Record<GlassesLanguage, string> = { en: 'en-US', ar: 'ar-AE' };
const LOCALE_CANDIDATES: Record<GlassesLanguage, string[]> = {
  en: ['en-US', 'en-GB', 'en-IN', 'en-AU', 'en-CA'],
  ar: ['ar-AE', 'ar-SA', 'ar-EG', 'ar-JO', 'ar-KW', 'ar-QA'],
};
const LISTEN_TIMEOUT_MS = 8000; // no speech at all within this time = silence

export type HeardResult =
  | { kind: 'heard'; text: string }
  | { kind: 'silence' }
  | { kind: 'error'; reason: 'permission' | 'unavailable' | 'language_not_installed' | 'busy' | 'failed'; message: string };

export type RecognizerInfo = {
  available: boolean;
  onDevice: boolean; // this phone has an on-device recognizer (languages may still need a download)
};

// The locale variant that worked last time, per language (this session only).
const workingLocale: Partial<Record<GlassesLanguage, string>> = {};

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export async function recognizerInfo(): Promise<RecognizerInfo> {
  return {
    available: safe(() => ExpoSpeechRecognitionModule.isRecognitionAvailable(), false),
    onDevice: safe(() => ExpoSpeechRecognitionModule.supportsOnDeviceRecognition(), false),
  };
}

// Offers the system download of the on-device model for a language (Android 13+).
// Never call it on a phone without an on-device recognizer: on Android 13 the native code then
// throws on the main thread, outside any try/catch, and the whole app crashes.
export async function downloadLanguage(language: GlassesLanguage): Promise<string> {
  if (!safe(() => ExpoSpeechRecognitionModule.supportsOnDeviceRecognition(), false)) return 'no_on_device';
  try {
    const result = await ExpoSpeechRecognitionModule.androidTriggerOfflineModelDownload({ locale: RECOGNIZER_LOCALE[language] });
    return result.status;
  } catch (error: any) {
    return String(error?.message ?? error);
  }
}

function listenWith(locale: string, onDevice: boolean): Promise<HeardResult> {
  return new Promise<HeardResult>((resolve) => {
    let done = false;
    let best = '';
    const subs: { remove(): void }[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (result: HeardResult) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      subs.forEach((s) => s.remove());
      resolve(result);
    };
    timer = setTimeout(() => {
      safe(() => ExpoSpeechRecognitionModule.abort(), undefined);
      finish(best ? { kind: 'heard', text: best } : { kind: 'silence' });
    }, LISTEN_TIMEOUT_MS);

    subs.push(
      on('result', (event) => {
        const text = event.results?.[0]?.transcript?.trim() ?? '';
        if (text) best = text;
        if (event.isFinal) finish(best ? { kind: 'heard', text: best } : { kind: 'silence' });
      }),
      // On-device Google recognition on Samsung often sends an EMPTY final result (→ "nomatch")
      // after good partial results, so keep the last partial text instead of calling it silence.
      on('nomatch', () => finish(best ? { kind: 'heard', text: best } : { kind: 'silence' })),
      on('error', (event) => {
        if (event.error === 'no-speech' || event.error === 'speech-timeout' || event.error === 'aborted') {
          finish(best ? { kind: 'heard', text: best } : { kind: 'silence' });
        } else if (event.error === 'language-not-supported') {
          finish({ kind: 'error', reason: 'language_not_installed', message: event.message });
        } else if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          finish({ kind: 'error', reason: 'permission', message: event.message });
        } else if (event.error === 'busy') {
          finish({ kind: 'error', reason: 'busy', message: event.message });
        } else {
          finish({ kind: 'error', reason: 'failed', message: `${event.error}: ${event.message}` });
        }
      }),
      on('end', () => finish(best ? { kind: 'heard', text: best } : { kind: 'silence' })),
    );

    try {
      ExpoSpeechRecognitionModule.start({
        lang: locale,
        interimResults: true,
        continuous: false,
        maxAlternatives: 1,
        requiresOnDeviceRecognition: onDevice,
        addsPunctuation: false,
        androidIntentOptions: {
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 1200,
          EXTRA_LANGUAGE_MODEL: 'web_search',
        },
      });
    } catch (error: any) {
      finish({ kind: 'error', reason: 'failed', message: String(error?.message ?? error) });
    }
  });
}

export async function listenOnce(language: GlassesLanguage, options: { allowNetwork: boolean }): Promise<HeardResult> {
  const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
  if (!permission.granted) return { kind: 'error', reason: 'permission', message: 'Microphone permission denied' };
  const info = await recognizerInfo();
  if (!info.available && !info.onDevice) {
    return { kind: 'error', reason: 'unavailable', message: 'Speech recognition is not available on this phone' };
  }
  if (!info.onDevice) {
    if (!options.allowNetwork) {
      return { kind: 'error', reason: 'language_not_installed', message: 'No on-device speech recognition on this phone' };
    }
    return listenWith(RECOGNIZER_LOCALE[language], false);
  }

  const known = workingLocale[language];
  const candidates = known ? [known, ...LOCALE_CANDIDATES[language].filter((l) => l !== known)] : LOCALE_CANDIDATES[language];
  let last: HeardResult = { kind: 'error', reason: 'language_not_installed', message: `On-device ${RECOGNIZER_LOCALE[language]} is not installed` };
  for (const locale of candidates) {
    const result = await listenWith(locale, true);
    if (result.kind === 'error' && result.reason === 'language_not_installed') {
      last = result;
      continue; // this variant is not on the phone: try the next one
    }
    workingLocale[language] = locale;
    return result;
  }
  return last;
}

export function stopListening() {
  safe(() => ExpoSpeechRecognitionModule.abort(), undefined);
}
