// Sends one frame to the awareness proxy. The proxy holds the vision API key; the app only sends
// the JPEG. Dev: the PC proxy via `adb reverse tcp:8787 tcp:8787`. Test APK: an HTTPS proxy set
// at build time with EXPO_PUBLIC_AWARENESS_URL (+ EXPO_PUBLIC_AWARENESS_TOKEN). The token only
// keeps strangers off the test endpoint; it is not a secret (anyone with the APK can read it).
import { parseAnalysis } from './parseAnalysis.ts';
import type { FrameAnalysis } from './types.ts';

export const PROXY_URL = (process.env.EXPO_PUBLIC_AWARENESS_URL || 'http://localhost:8787').replace(/\/+$/, '');
const TOKEN = process.env.EXPO_PUBLIC_AWARENESS_TOKEN || '';
const authHeaders: Record<string, string> = TOKEN ? { 'X-Aman-Token': TOKEN } : {};
export const REQUEST_TIMEOUT_MS = 8000;

export type AnalyzeResult =
  | { ok: true; analysis: FrameAnalysis; roundTripMs: number; upstreamMs: number | null; mock: boolean }
  | { ok: false; kind: 'network' | 'timeout' | 'server' | 'invalid' | 'busy'; message: string; roundTripMs: number };

// previousBase64: the frame sent before this one (about 1 s earlier), so a model that reads both
// can see movement. Servers that don't use it ignore it.
export async function analyzeFrame(jpegBase64: string, previousBase64?: string | null): Promise<AnalyzeResult> {
  const started = Date.now();
  const elapsed = () => Date.now() - started;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${PROXY_URL}/awareness/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders },
      body: JSON.stringify(previousBase64 ? { imageBase64: jpegBase64, previousBase64 } : { imageBase64: jpegBase64 }),
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null);
    if (response.status === 429) return { ok: false, kind: 'busy', message: 'proxy busy', roundTripMs: elapsed() };
    if (!response.ok) {
      return { ok: false, kind: 'server', message: `${response.status} ${body?.error ?? ''}`.trim(), roundTripMs: elapsed() };
    }
    const analysis = parseAnalysis(body?.analysis);
    if (!analysis) return { ok: false, kind: 'invalid', message: 'invalid JSON from model', roundTripMs: elapsed() };
    return {
      ok: true,
      analysis,
      roundTripMs: elapsed(),
      upstreamMs: typeof body?.upstreamMs === 'number' ? body.upstreamMs : null,
      mock: body?.mock === true,
    };
  } catch (error: any) {
    if (controller.signal.aborted) return { ok: false, kind: 'timeout', message: 'timed out', roundTripMs: elapsed() };
    return { ok: false, kind: 'network', message: String(error?.message ?? error), roundTripMs: elapsed() };
  } finally {
    clearTimeout(timeout);
  }
}

export type DescribeResult =
  | { ok: true; en: string; ar: string | null; provider: string; roundTripMs: number }
  | { ok: false; message: string; roundTripMs: number };

// "What's in front of me?": one fresh frame, one short sentence (English and/or Arabic).
// Servers without this route answer 404; the caller then uses the last scene instead.
export async function describeFrame(jpegBase64: string, lang: 'en' | 'ar' | 'both', timeoutMs = 6000): Promise<DescribeResult> {
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${PROXY_URL}/awareness/describe`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders },
      body: JSON.stringify({ imageBase64: jpegBase64, lang }),
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null);
    const en = typeof body?.en === 'string' ? body.en.trim() : '';
    const ar = typeof body?.ar === 'string' && body.ar.trim() ? body.ar.trim() : null;
    if (!response.ok || (!en && !ar)) return { ok: false, message: `${response.status}`, roundTripMs: Date.now() - started };
    return { ok: true, en, ar, provider: String(body?.provider ?? ''), roundTripMs: Date.now() - started };
  } catch (error: any) {
    return { ok: false, message: String(error?.message ?? error), roundTripMs: Date.now() - started };
  } finally {
    clearTimeout(timeout);
  }
}

// Used for "No connection" / "Back online" (re-checked every 5 s while paused).
export async function checkProxy(): Promise<{ ok: boolean; mock?: boolean; model?: string; minIntervalMs?: number; maxInFlight?: number }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(`${PROXY_URL}/health`, { headers: authHeaders, signal: controller.signal });
    const body = await response.json();
    return {
      ok: response.ok && body?.ok === true,
      mock: body?.mock,
      model: body?.model,
      minIntervalMs: typeof body?.minIntervalMs === 'number' ? body.minIntervalMs : undefined,
      maxInFlight: typeof body?.maxInFlight === 'number' ? body.maxInFlight : undefined,
    };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timeout);
  }
}

// Conversation (P3A): a question about the current picture, with the last turns, answered by
// Muse Spark through our proxy (POST /awareness/ask). notDeployed = the server does not have the
// endpoint yet (404/405/503): the app falls back to describing the scene.
export type AskResult =
  | { ok: true; answer: string; roundTripMs: number }
  | { ok: false; notDeployed: boolean; message: string; roundTripMs: number };

export async function askAboutFrame(
  jpegBase64: string,
  question: string,
  history: { q: string; a: string }[],
  lastScene: string | null,
  lang: 'en' | 'ar',
  timeoutMs = 10_000,
): Promise<AskResult> {
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${PROXY_URL}/awareness/ask`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders },
      body: JSON.stringify({ imageBase64: jpegBase64, question, history, lastScene, lang }),
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null);
    const answer = typeof body?.answer === 'string' ? body.answer.trim() : '';
    if (response.ok && answer) return { ok: true, answer, roundTripMs: Date.now() - started };
    const notDeployed = response.status === 404 || response.status === 405 || (response.status === 503 && body?.error === 'ask_unavailable');
    return { ok: false, notDeployed, message: `${response.status} ${body?.error ?? ''}`.trim(), roundTripMs: Date.now() - started };
  } catch (error: any) {
    return { ok: false, notDeployed: false, message: String(error?.message ?? error), roundTripMs: Date.now() - started };
  } finally {
    clearTimeout(timeout);
  }
}
