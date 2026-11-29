// Capture-button "describe the surroundings" (step 6): which line to say for each outcome. Pure and
// unit-tested; describeOnce.ts does the camera / network work. The description itself comes from
// our proxy's describe service (one sentence, ≤ 12 words, steps / stairs / doors / traffic /
// obstacles first, signs read, people never identified).

export type DescribeOutcome =
  | { kind: 'busy' } // a description is already on its way
  | { kind: 'noGlasses' } // glasses not connected (and no test camera)
  | { kind: 'noCamera' } // camera did not give a picture in time
  | { kind: 'offline' } // no internet
  | { kind: 'failed' } // the service did not answer usefully
  | { kind: 'scene'; en: string | null; ar: string | null };

export type DescribeLine =
  | { key: 'busy' | 'noGlasses' | 'noCamera' | 'offline' | 'failed' }
  | { key: 'scene'; text: string; lang: 'en' | 'ar' };

export const FRAME_WAIT_MS = 8000; // camera start (glasses wake up) + first picture

// Lines to speak, in the user's language(s). 'both' = English then Arabic.
export function describeLines(outcome: DescribeOutcome, speech: 'en' | 'ar' | 'both'): DescribeLine[] {
  if (outcome.kind !== 'scene') return [{ key: outcome.kind }];
  const langs: Array<'en' | 'ar'> = speech === 'both' ? ['en', 'ar'] : [speech];
  const lines: DescribeLine[] = [];
  for (const lang of langs) {
    const text = lang === 'ar' ? outcome.ar : outcome.en;
    if (text) lines.push({ key: 'scene', text, lang });
  }
  // Arabic asked but only English came back (e.g. the fallback service): say the English rather
  // than nothing; Awareness translates where it can.
  if (lines.length === 0) {
    const any = outcome.en ?? outcome.ar;
    if (any) lines.push({ key: 'scene', text: any, lang: outcome.en ? 'en' : 'ar' });
    else return [{ key: 'failed' }];
  }
  return lines;
}
