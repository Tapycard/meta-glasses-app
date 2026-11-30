// Wearer settings changed from a family phone (server: AmanSettingsController.php).
// - Family phone: getWearerSettings / setWearerSettings (WearerSettingsSheet.tsx).
// - Wearer's phone: <WearerSettingsSync/> (mounted once in App.js). Every 5 s, while this phone is
//   set up as the wearer's phone: apply a newer family change and say it in the glasses; otherwise
//   publish its own current settings and installed voices so the family sees them.
// Rules are pure and tested in remoteSettings.ts.
import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PROXY_URL } from './visionClient.ts';
import { getSettings, loadSettings, updateSettings } from './amanSettings.ts';
import { announcement, differences, remotePart, toApply, type RemoteRecord, type RemoteSettings, type RemoteVoice } from './remoteSettings.ts';
import { watches } from '../glasses/glassesAlerts';
import { diag } from '../glasses/diag.ts';
import { loadVoices, voice } from '../glasses/voiceOut.ts';
import { voicesFor } from '../glasses/voicePick.ts';

const TOKEN = process.env.EXPO_PUBLIC_AWARENESS_TOKEN || '';
const POLL_MS = 5000;
const REPORT_MS = 30_000;
const APPLIED_KEY = 'aman:remote-settings:applied:v1';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${PROXY_URL}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(TOKEN ? { 'X-Aman-Token': TOKEN } : {}) },
      signal: controller.signal,
    });
    const body = await response.json().catch(() => ({}));
    if (response.status === 404 && !body?.error) throw new Error('not_on_server');
    if (!response.ok || body?.ok === false) throw new Error(body?.error ?? `HTTP ${response.status}`);
    return body as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function getWearerSettings(watchId: string): Promise<RemoteRecord | null> {
  const body = await request<{ record: RemoteRecord | null }>(`/wearer/settings?watchId=${encodeURIComponent(watchId)}`);
  return body.record ?? null;
}

export async function setWearerSettings(
  watchId: string,
  settings: Partial<RemoteSettings>,
  by: string,
  source: 'family' | 'wearer' = 'family',
  ifUpdatedAt?: number,
): Promise<RemoteRecord> {
  const payload = { watchId, settings, by, source, ...(ifUpdatedAt !== undefined ? { ifUpdatedAt } : {}) };
  const body = await request<{ record: RemoteRecord }>('/wearer/settings', { method: 'POST', body: JSON.stringify(payload) });
  return body.record;
}

async function report(watchId: string, appliedAt: number, voices: RemoteVoice[] | null) {
  await request('/wearer/report', { method: 'POST', body: JSON.stringify({ watchId, appliedAt, ...(voices ? { voices } : {}) }) });
}

async function installedVoices(): Promise<RemoteVoice[]> {
  const all = await loadVoices();
  return (['en', 'ar'] as const).flatMap((lang) =>
    voicesFor(all, lang)
      .slice(0, 40)
      .map((v, i) => ({ id: v.identifier, lang, label: `${v.language.replace(/_/g, '-')} ${i + 1}` })),
  );
}

async function loadApplied(): Promise<Record<string, number>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(APPLIED_KEY)) || '{}');
  } catch {
    return {};
  }
}

// One round for one watch.
async function syncOnce(watchId: string, applied: Record<string, number>, sendVoices: boolean): Promise<void> {
  const record = await getWearerSettings(watchId);
  const local = remotePart(getSettings() as any);
  const last = applied[watchId] ?? 0;
  const patch = toApply(local, record, last);
  if (patch && record) {
    await updateSettings(patch);
    applied[watchId] = record.updatedAt;
    await AsyncStorage.setItem(APPLIED_KEY, JSON.stringify(applied)).catch(() => {});
    const lang = (patch.speech ?? local.speech) === 'ar' ? 'ar' : 'en';
    diag('[settings] applied from family', JSON.stringify(patch));
    void voice.say({ priority: 'system', source: 'glasses', lines: [{ text: announcement(patch, record.updatedBy, lang), lang }], earcon: 'glasses' });
    await report(watchId, record.updatedAt, await installedVoices());
    return;
  }
  // Nothing new from the family: publish this phone's settings when the server's differ.
  const changed = Object.keys(differences((record?.settings ?? {}) as RemoteSettings, local)).length > 0 || !record?.updatedAt;
  if (changed) {
    try {
      const saved = await setWearerSettings(watchId, local, '', 'wearer', record?.updatedAt ?? 0);
      applied[watchId] = saved.updatedAt;
      await AsyncStorage.setItem(APPLIED_KEY, JSON.stringify(applied)).catch(() => {});
    } catch (error: any) {
      if (String(error?.message) === 'changed') return; // a family change arrived: applied next round
      throw error;
    }
  }
  await report(watchId, applied[watchId] ?? 0, sendVoices || changed ? await installedVoices() : null);
}

export function WearerSettingsSync() {
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastReport = 0;
    let ids: string[] = [];
    let idsAt = 0;
    const tick = async () => {
      try {
        const s = await loadSettings();
        if (s.wearerPhone) {
          if (!ids.length || Date.now() - idsAt > 5 * 60_000) {
            ids = (await watches()).map((w) => w.id).slice(0, 3);
            idsAt = Date.now();
          }
          const applied = await loadApplied();
          const sendVoices = Date.now() - lastReport > REPORT_MS;
          for (const id of ids) await syncOnce(id, applied, sendVoices);
          if (sendVoices) lastReport = Date.now();
        }
      } catch (error: any) {
        const msg = String(error?.message ?? error);
        if (msg !== 'not_on_server') diag('[settings] sync failed', msg);
      }
      if (!stopped) timer = setTimeout(tick, POLL_MS);
    };
    timer = setTimeout(tick, 2000);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, []);
  return null;
}
