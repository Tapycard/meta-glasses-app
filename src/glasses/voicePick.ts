// Which installed text-to-speech voice Tapy speaks with. Pure and unit-tested.
// Without a chosen voice Android uses the phone's default engine voice, which on some phones is an
// accented (e.g. Chinese) voice reading English. So: a voice the wearer picked, else the clearest
// installed voice for the language (US / UK English, UAE / Saudi Arabic), on-device before network
// (network voices add delay and fail offline), "Enhanced" quality first.

export type TtsVoice = { identifier: string; name: string; quality: string; language: string };
export type VoiceLang = 'en' | 'ar';

const PREFERRED_LOCALE: Record<VoiceLang, string[]> = {
  en: ['en-us', 'en-gb', 'en-au', 'en-ca', 'en-ie'],
  ar: ['ar-ae', 'ar-sa', 'ar-xa', 'ar'],
};

function locale(v: TtsVoice): string {
  return v.language.replace(/_/g, '-').toLowerCase();
}

export function voicesFor(voices: TtsVoice[], lang: VoiceLang): TtsVoice[] {
  return voices
    .filter((v) => locale(v) === lang || locale(v).startsWith(`${lang}-`))
    .sort((a, b) => score(b, lang) - score(a, lang) || a.identifier.localeCompare(b.identifier));
}

export function score(v: TtsVoice, lang: VoiceLang): number {
  const id = `${v.identifier} ${v.name}`.toLowerCase();
  const rank = PREFERRED_LOCALE[lang].indexOf(locale(v));
  let s = rank === -1 ? 0 : 20 - rank * 3; // en-US 20, en-GB 17, …; other variants (en-IN …) 0
  if (v.quality === 'Enhanced') s += 4;
  if (id.includes('network')) s -= 8; // needs internet, slower to start
  if (id.includes('local')) s += 2;
  if (id.includes('legacy')) s -= 2;
  return s;
}

// The saved choice when it is still installed, else the best voice, else null (engine default).
export function pickVoice(voices: TtsVoice[], lang: VoiceLang, saved: string | null | undefined): string | null {
  const list = voicesFor(voices, lang);
  if (saved && list.some((v) => v.identifier === saved)) return saved;
  return list[0]?.identifier ?? null;
}

// "Change voice": the next voice in the list (wraps around).
export function nextVoice(voices: TtsVoice[], lang: VoiceLang, current: string | null): string | null {
  const list = voicesFor(voices, lang);
  if (list.length === 0) return null;
  const i = list.findIndex((v) => v.identifier === current);
  return list[(i + 1) % list.length].identifier;
}

// Short label for the screen: "English (US) · voice 2 of 9".
export function voiceLabel(voices: TtsVoice[], lang: VoiceLang, id: string | null): string {
  const list = voicesFor(voices, lang);
  const i = list.findIndex((v) => v.identifier === id);
  if (i === -1) return 'Phone default';
  const v = list[i];
  return `${v.language.replace(/_/g, '-')} · ${i + 1}/${list.length}`;
}
