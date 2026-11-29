// Hands-free listening (wearer asks out loud, no button): is what the microphone heard meant for
// Tapy? Pure and unit-tested. Accepted:
//   - anything starting with the name ("Tapy, …" / "Hey Tapy …"; the recognizer often writes it
//     as tappy / tapi / tabby / happy), the name is removed from the question;
//   - a question or request about the surroundings ("what's in front of me", "where are the keys",
//     "describe the room", "is the path clear", "read the sign", "what colour is this", Arabic too).
// Ignored: other chatter (people talking nearby, TV) and Tapy's own speech (echo).

// (\b does not work with Arabic letters, so the end of the name is a space, punctuation or the end.)
const WAKE = /^(hey|hi|ok|okay)?[\s,]*(tapy|tappy|tapi|tappi|tabby|taby|tabi|happy|تابي|تاپي)(?=[\s,.:!?-]|$)[\s,.:!?-]*/i;

const QUESTION_START = [
  /^(what|what's|whats|where|where's|wheres|who|who's|is|are|was|can you|could you|how many|how far|which|do you see|tell me)\b/i,
  /^(describe|read|look|find|check|show)\b/i,
  /^(ايش|إيش|شو|وين|منو|من|في|هل|كم|وصف|وصّف|اقرأ|اقرا|شوف|قول لي|قولي)(\s|$)/,
];
const ABOUT_SURROUNDINGS = /\b(front of me|in front|room|around me|path|door|stairs|table|sign|colou?r|anyone|anybody|someone|keys?|items?|this|that|here|left|right|ahead|behind)\b|قدامي|الغرفة|حولي|الطريق|الباب|الدرج|الطاولة|اللوحة|لون|أحد|هني|يمين|يسار/i;

export type Addressed = { ask: true; question: string } | { ask: false; why: 'empty' | 'echo' | 'chatter' };

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

// Share of the heard words that were in Tapy's own last sentence (≥ 0.6 = our own voice).
function echoScore(heard: string, lastSpoken: string | null): number {
  if (!lastSpoken) return 0;
  const said = new Set(normalize(lastSpoken).split(' '));
  const words = normalize(heard).split(' ').filter(Boolean);
  if (words.length === 0) return 0;
  return words.filter((w) => said.has(w)).length / words.length;
}

export function addressedToTapy(heard: string, lastSpoken: string | null = null): Addressed {
  const text = heard.trim();
  if (!text) return { ask: false, why: 'empty' };
  if (echoScore(text, lastSpoken) >= 0.6) return { ask: false, why: 'echo' };
  const wake = text.match(WAKE);
  if (wake) {
    const rest = text.slice(wake[0].length).trim();
    return rest ? { ask: true, question: rest } : { ask: true, question: "What's in front of me?" };
  }
  const words = normalize(text).split(' ').filter(Boolean);
  if (words.length < 2) return { ask: false, why: 'chatter' };
  // "Where …" questions are always about the surroundings (where am I, where is the door …).
  const whereQuestion = /^(where|where's|wheres|وين)(\s|$)/i.test(text);
  if (QUESTION_START.some((r) => r.test(text)) && (whereQuestion || ABOUT_SURROUNDINGS.test(text) || text.endsWith('?'))) {
    return { ask: true, question: text };
  }
  return { ask: false, why: 'chatter' };
}
