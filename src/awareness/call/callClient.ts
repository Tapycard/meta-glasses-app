// Glasses video call: talks to the Aman proxy (tools/awareness-laravel/AmanCallController.php),
// which issues Agora tokens and keeps a small call record. The Agora App Certificate stays on the
// server; the app only receives a per-call token. Family members find a call by the watch they share.
import { PROXY_URL } from '../visionClient.ts';
import { watches } from '../../glasses/glassesAlerts';
import Storage from '../../../utils/storage';
import type { CallCredentials } from '../../../modules/tapy-glasses';

const TOKEN = process.env.EXPO_PUBLIC_AWARENESS_TOKEN || '';
const headers: Record<string, string> = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
  ...(TOKEN ? { 'X-Aman-Token': TOKEN } : {}),
};

export type CallInfo = CallCredentials & { callId: string };
// to: 'family' = the wearer is calling the family; 'wearer' = a family member is calling the wearer
// (the wearer's phone answers by itself). Older servers omit it ('family').
export type CallDirection = 'family' | 'wearer';
export type IncomingCall = {
  callId: string;
  watchId: string;
  callerName: string;
  to?: CallDirection;
  state: 'ringing' | 'active';
  startedAt: number;
};
export type CallRecordState = 'ringing' | 'active' | 'ended' | 'missed' | 'unknown';

async function request<T>(path: string, init?: RequestInit, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${PROXY_URL}${path}`, { ...init, headers, signal: controller.signal });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body?.ok === false) {
      const reason = body?.error ?? `HTTP ${response.status}`;
      // 404 = the call routes are missing on the server (routes/web.php), not an app problem.
      if (reason === 'agora_not_configured') throw new Error('Video calls are not set up on the server yet (Agora keys missing).');
      if (response.status === 404 && !body?.error) throw new Error('Video calls are not set up on the server yet (call routes missing).');
      throw new Error(`Call service: ${reason}`);
    }
    return body as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function myName(): Promise<string> {
  try {
    let user: any = await Storage.getItem('loginUserData');
    if (typeof user === 'string') user = JSON.parse(user);
    return String(user?.name || user?.username || 'Family member').slice(0, 40);
  } catch {
    return 'Family member';
  }
}

// Calls this phone started or declined: never ring for them here.
export const ownCallIds = new Set<string>();
export const declinedCallIds = new Set<string>();

export async function startCall(watchId: string, to: CallDirection = 'family'): Promise<CallInfo> {
  const info = await request<CallInfo>('/call/start', { method: 'POST', body: JSON.stringify({ watchId, callerName: await myName(), to }) });
  ownCallIds.add(info.callId);
  return info;
}

export async function joinCall(callId: string): Promise<CallInfo> {
  return request<CallInfo>('/call/join', { method: 'POST', body: JSON.stringify({ callId }) });
}

export async function endCall(callId: string): Promise<void> {
  await request('/call/end', { method: 'POST', body: JSON.stringify({ callId }) }).catch(() => {});
}

export async function callStatus(callId: string): Promise<{ state: CallRecordState; joined: number }> {
  return request('/call/status?callId=' + encodeURIComponent(callId));
}

// Calls ringing (or in progress) on any watch this account has.
export async function incomingCalls(): Promise<IncomingCall[]> {
  const ids = (await watches()).map((w) => w.id);
  if (ids.length === 0) return [];
  return incomingCallsFor(ids);
}

export async function incomingCallsFor(ids: string[]): Promise<IncomingCall[]> {
  const body = await request<{ calls: IncomingCall[] }>('/call/incoming?watchIds=' + encodeURIComponent(ids.join(',')), undefined, 6000);
  return body.calls ?? [];
}
