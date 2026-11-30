// Wearer settings changed from a family phone. Pure and unit-tested; the network and storage live
// in wearerSettingsSync.ts. The wearer's phone applies a family change once (newer updatedAt than
// the last one it applied) and says in the glasses what changed, in the wearer's language.

export type RemoteSettings = {
  speech: 'en' | 'ar';
  voiceEn: string | null;
  voiceAr: string | null;
  handsFree: boolean;
  autoVideo: boolean;
  watchAlert: boolean;
};
export type RemoteKey = keyof RemoteSettings;
export const REMOTE_KEYS: RemoteKey[] = ['speech', 'voiceEn', 'voiceAr', 'handsFree', 'autoVideo', 'watchAlert'];

export type RemoteVoice = { id: string; lang: 'en' | 'ar'; label: string };
export type RemoteRecord = {
  settings: Partial<RemoteSettings>;
  updatedAt: number;
  updatedBy?: string;
  source?: 'family' | 'wearer';
  voices?: RemoteVoice[];
  appliedAt?: number;
  seenAt?: number;
};

export function remotePart(s: RemoteSettings): RemoteSettings {
  return {
    speech: s.speech === 'ar' ? 'ar' : 'en',
    voiceEn: s.voiceEn ?? null,
    voiceAr: s.voiceAr ?? null,
    handsFree: !!s.handsFree,
    autoVideo: !!s.autoVideo,
    watchAlert: !!s.watchAlert,
  };
}

export function differences(a: RemoteSettings, b: Partial<RemoteSettings>): Partial<RemoteSettings> {
  const out: Partial<RemoteSettings> = {};
  for (const k of REMOTE_KEYS) {
    if (k in b && b[k] !== undefined && b[k] !== a[k]) (out as any)[k] = b[k];
  }
  return out;
}

// What the wearer's phone should change now, or null (nothing new, or its own change).
export function toApply(local: RemoteSettings, record: RemoteRecord | null, lastAppliedAt: number): Partial<RemoteSettings> | null {
  if (!record || !record.updatedAt || record.updatedAt <= lastAppliedAt) return null;
  if (record.source === 'wearer') return null;
  const patch = differences(local, record.settings ?? {});
  return Object.keys(patch).length ? patch : null;
}

const NAMES = {
  en: {
    speech: (v: any) => (v === 'ar' ? 'language Arabic' : 'language English'),
    voiceEn: () => 'new voice',
    voiceAr: () => 'new voice',
    handsFree: (v: any) => `hands-free ${v ? 'on' : 'off'}`,
    autoVideo: (v: any) => `automatic video ${v ? 'on' : 'off'}`,
    watchAlert: (v: any) => `watch alert ${v ? 'on' : 'off'}`,
  },
  ar: {
    speech: (v: any) => (v === 'ar' ? 'اللغة عربي' : 'اللغة إنجليزي'),
    voiceEn: () => 'صوت جديد',
    voiceAr: () => 'صوت جديد',
    handsFree: (v: any) => `بدون يدين ${v ? 'شغّال' : 'طافي'}`,
    autoVideo: (v: any) => `الفيديو التلقائي ${v ? 'شغّال' : 'طافي'}`,
    watchAlert: (v: any) => `تنبيه الساعة ${v ? 'شغّال' : 'طافي'}`,
  },
} as const;

// "Mona changed your settings: hands-free on, new voice." (in the language the wearer now uses)
export function announcement(patch: Partial<RemoteSettings>, by: string | undefined, lang: 'en' | 'ar'): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const k of REMOTE_KEYS) {
    if (!(k in patch)) continue;
    const text = NAMES[lang][k]((patch as any)[k]);
    if (seen.has(text)) continue;
    seen.add(text);
    parts.push(text);
  }
  const who = (by ?? '').trim();
  if (lang === 'ar') return `${who || 'العائلة'} غيّر إعداداتك: ${parts.join('، ')}.`;
  return `${who || 'Your family'} changed your settings: ${parts.join(', ')}.`;
}

// Family screen: has the wearer's phone picked up the latest change?
export type SyncView = 'applied' | 'waiting' | 'neverSeen';
export function syncView(record: RemoteRecord | null): SyncView {
  if (!record || !record.seenAt) return 'neverSeen';
  if (!record.updatedAt || (record.appliedAt ?? 0) >= record.updatedAt || record.source === 'wearer') return 'applied';
  return 'waiting';
}
