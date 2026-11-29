// Builds the spoken line for an alert in the caregiver's language.
import type { AlertEvent } from './alarmEvents.ts';
import { alertTemplatesAr } from './templates.ar.ts';
import { alertTemplatesEn } from './templates.en.ts';

export type GlassesLanguage = 'en' | 'ar';

export const MAX_WORDS = 20;

export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

// Discreet mode keeps zone names only and no addresses; the current templates carry no
// location at all, so the line is the same either way.
export function composeAlert(event: AlertEvent, watchName: string, language: GlassesLanguage): string {
  const templates = language === 'ar' ? alertTemplatesAr : alertTemplatesEn;
  return templates[event.kind](watchName, event.zoneName);
}
