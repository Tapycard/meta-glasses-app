// Per-watch voice profile, kept on this phone only (no backend change): the names a caregiver
// may say in English and Arabic (e.g. Sara / سارة), and the watch's phone number for "call".
// The backend stores a single device name, so that name is always included.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { VoiceWatch } from './intents.ts';

const KEY = 'glasses_voice_profiles';

export type VoiceProfile = { nameEn: string; nameAr: string; phone: string };
export type VoiceProfiles = Record<string, VoiceProfile>;

export const EMPTY_PROFILE: VoiceProfile = { nameEn: '', nameAr: '', phone: '' };

export async function loadProfiles(): Promise<VoiceProfiles> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function saveProfile(watchId: string, profile: VoiceProfile): Promise<VoiceProfiles> {
  const all = await loadProfiles();
  all[watchId] = { nameEn: profile.nameEn.trim(), nameAr: profile.nameAr.trim(), phone: profile.phone.trim() };
  await AsyncStorage.setItem(KEY, JSON.stringify(all));
  return all;
}

export const isValidPhone = (phone: string) => /^\+?\d{7,15}$/.test(phone.replace(/[\s-]/g, ''));

// Pure: watch list for the intent router. English name first, then Arabic, then the backend name.
export function toVoiceWatches(devices: { id: string; name: string }[], profiles: VoiceProfiles): VoiceWatch[] {
  return devices.map((d) => {
    const p = profiles[d.id] ?? EMPTY_PROFILE;
    const names = [p.nameEn, p.nameAr, d.name].map((n) => n?.trim()).filter((n): n is string => !!n);
    return { id: d.id, names: [...new Set(names)] };
  });
}
