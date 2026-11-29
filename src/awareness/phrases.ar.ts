// Spoken lines for Aman Awareness (Gulf Arabic). Same rules as English: at most 12 words,
// never from a model, never identify people. Needs review by a native Gulf Arabic speaker.
// Scene descriptions stay English: Azure Image Analysis has no Arabic captions.
import type { Phrases } from './phrases.en.ts';
import type { Direction } from './types.ts';

const SIDE: Record<Direction, string> = { left: 'على يسارك', ahead: 'قدامك', right: 'على يمينك' };

export const PHRASES_AR: Phrases = {
  obstacle: 'قف. في عائق قدامك.',
  stairs: 'قف. في درج قدامك.',
  waving: (direction: Direction) => `في أحد يأشّر لك، ${SIDE[direction]}.`,
  approaching: (direction: Direction) => `في أحد جاي صوبك، ${SIDE[direction]}.`,
  awarenessOn: 'الوعي شغّال.',
  awarenessOff: 'الوعي طافي.',
  demoOn: 'وضع العرض شغّال.',
  demoOff: 'وضع العرض طافي.',
  cameraOff: 'الكاميرا طافية. الوعي متوقف.',
  noConnection: 'ما في اتصال. الوعي متوقف.',
  backOnline: 'رجع الاتصال.',
  delayed: 'التحليل متأخر.',
  notSure: 'مو متأكد.',
  looking: 'أشوف لك.',
  stillLooking: 'بعدني أشوف.',
  noGlasses: 'النظارة مب متصلة. وصّلها من تطبيق تابي.',
  noCamera: 'الكاميرا مب متوفرة. جرّب بعد شوي.',
  describeOffline: 'ما في اتصال. جرّب لما يرجع النت.',
  describeFailed: 'ما قدرت أوصف الحين. اضغط مرة ثانية.',
  voiceUnavailable: 'الأسئلة بالصوت مب متوفرة على هالتلفون.',
};
