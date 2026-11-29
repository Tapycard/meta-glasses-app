import { PHRASES, type AwarenessLanguage, type Phrases } from './phrases.en.ts';
import { PHRASES_AR } from './phrases.ar.ts';

export const phrasesFor = (language: AwarenessLanguage): Phrases => (language === 'ar' ? PHRASES_AR : PHRASES);
