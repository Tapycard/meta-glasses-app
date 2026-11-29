// Voice intent router (v1, CLAUDE.md "Intents"): WHERE(name), STATUS(name), DIRECTIONS,
// CALL(name), ACK, NOT_NOW, AGAIN, STOP, plus YES/NO for the call confirmation.
// English and Gulf Arabic. Pure and unit-tested; no LLM. Unmatched speech returns UNKNOWN and
// the dialog reprompts (an LLM fallback, if ever added, goes behind the backend proxy).
import type { GlassesLanguage } from '../composer.ts';

export type IntentType =
  | 'WHERE'
  | 'STATUS'
  | 'DIRECTIONS'
  | 'CALL'
  | 'ACK'
  | 'NOT_NOW'
  | 'AGAIN'
  | 'STOP'
  | 'YES'
  | 'NO'
  | 'UNKNOWN';

export type VoiceWatch = { id: string; names: string[] };

export type Intent = {
  type: IntentType;
  watchId: string | null; // the watch named in the utterance, if any
  language: GlassesLanguage; // the language the user spoke
};

// Lowercase, drop punctuation and Arabic diacritics/tatweel, unify alef/ya/ta marbuta forms.
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, '') // harakat, dagger alef, tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[’`]/g, "'")
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const detectLanguage = (text: string): GlassesLanguage => (/[؀-ۿ]/.test(text) ? 'ar' : 'en');

// Phrases are matched on whole words after normalize(). Arabic entries are written normalized
// (ة→ه, أ→ا, ى→ي). Order = priority: the first intent with a match wins.
const PHRASES: [IntentType, string[]][] = [
  ['STOP', ['stop', 'cancel', 'done', 'never mind', 'nevermind', 'خلاص', 'وقف', 'الغي', 'كنسل', 'بس خلاص']],
  ['NOT_NOW', ['not now', 'later', 'remind me later', 'مو الحين', 'مب الحين', 'مش الحين', 'بعدين', 'مو هالحين']],
  ['AGAIN', ['again', 'repeat', 'say again', 'say that again', 'what did you say', 'pardon', 'عيد', 'عيدها', 'مره ثانيه', 'كرر', 'شو قلت', 'شنو قلت']],
  ['NO', ['no', 'nope', 'no thanks', "don't", 'لا', 'لاء', 'لا شكرا', 'لا تتصل']],
  ['CALL', ['call', 'phone', 'ring', 'dial', 'اتصل', 'اتصلي', 'كلم', 'كلمي', 'دق', 'دق علي', 'اتصال']],
  ['DIRECTIONS', ['directions', 'direction', 'navigate', 'navigation', 'take me', 'route', 'how do i get', 'الاتجاهات', 'اتجاهات', 'وديني', 'ودني', 'الطريق', 'طريق', 'خريطه', 'الخريطه', 'دلني']],
  ['WHERE', ['where', "where's", 'wheres', 'location', 'find', 'وين', 'فين', 'مكان', 'موقع', 'وينه', 'وينها']],
  ['STATUS', ['status', 'how is', "how's", 'hows', 'battery', 'is she ok', 'is he ok', 'شلون', 'كيف', 'حال', 'بطاريه', 'البطاريه', 'وضع', 'شو وضع', 'شخباره', 'شخبارها']],
  ['YES', ['yes', 'yeah', 'yep', 'yup', 'sure', 'ok', 'okay', 'go ahead', 'do it', 'ايه', 'اي', 'نعم', 'اكيد', 'هيه', 'ايوه', 'تمام', 'اوكي', 'زين']],
  ['ACK', ['got it', 'acknowledge', 'acknowledged', 'on my way', "i'm on it", 'im on it', 'seen', 'شفته', 'شفتها', 'انا رايح', 'رايح', 'جاي', 'وصلني', 'استلمت']],
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\']/g, '\\$&');
const PATTERNS: [IntentType, RegExp][] = PHRASES.map(([type, list]) => [
  type,
  new RegExp(`(?:^| )(?:${list.map((p) => escape(normalize(p))).join('|')})(?= |$)`),
]);

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

// Arabic speech often glues a preposition/conjunction to the name: "لسارة", "وسارة", "بسارة".
const ARABIC_PREFIXES = ['ل', 'و', 'ب'];

function wordMatchesName(word: string, name: string): boolean {
  if (word === name) return true;
  if (name.length >= 4 && editDistance(word, name) <= 1) return true;
  if (/[؀-ۿ]/.test(word)) {
    for (const p of ARABIC_PREFIXES) if (word.startsWith(p) && word.slice(1) === name) return true;
  }
  return false;
}

// Matches the utterance against each watch's spoken-name list (e.g. Sara / سارة / Sarah).
export function matchWatch(text: string, watches: VoiceWatch[]): string | null {
  const said = normalize(text);
  const words = said.split(' ');
  for (const watch of watches) {
    for (const raw of watch.names) {
      const name = normalize(raw);
      if (!name) continue;
      if (name.includes(' ')) {
        if (` ${said} `.includes(` ${name} `)) return watch.id;
      } else if (words.some((w) => wordMatchesName(w, name))) {
        return watch.id;
      }
    }
  }
  return null;
}

export function parseIntent(text: string, watches: VoiceWatch[]): Intent {
  const said = normalize(text);
  const language = detectLanguage(text);
  const watchId = matchWatch(text, watches);
  const match = PATTERNS.find(([, re]) => re.test(said));
  let type: IntentType = match ? match[0] : 'UNKNOWN';
  // Just a name ("Sara?" / "سارة؟") means "where is she".
  if (type === 'UNKNOWN' && watchId) type = 'WHERE';
  return { type, watchId, language };
}
