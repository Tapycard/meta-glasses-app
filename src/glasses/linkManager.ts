// Keeps the glasses link (DAT session) open while Tapy is in the foreground, whether the camera is
// on or off. Thin runner around the pure policy in linkMachine.ts:
//   - every state change from the SDK and a heartbeat every HEARTBEAT_MS read the real state
//     (getLinkState() asks the SDK; nothing is cached) and take one step;
//   - drops are retried with backoff (1 s, 2 s, 4 s … 30 s); STARTED resets it;
//   - refresh() (pull-to-refresh / Refresh button) does a fresh check and retries right away.
// Background / Tapy closed: the Android keep-connected service (GlassesLinkService, ongoing
// notification) keeps the link up with the same backoff. It runs while the glasses are approved
// and "Stay connected in the background" is on (default). Without it, nothing new is opened in
// the background, but an open link is kept.
import { useCallback, useEffect, useState } from 'react';
import { AppState, PermissionsAndroid, Platform, type AppStateStatus } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { addLinkListener, getLinkState, isLinkKeptAlive, linkClose, linkKeepAlive, linkOpen } from '../../modules/tapy-glasses';
import Storage from '../../utils/storage';
import { getState } from '../../modules/tapy-glasses';
import { summarize } from './glassesState';
import { getGlassesMode } from './glassesAlerts';
import { getSettings, loadSettings } from '../awareness/amanSettings.ts';
import { INITIAL_NOTICES, nextNotices, type Notice, type NoticeState } from './glassesNotices.ts';
import { noticeTemplatesEn } from './templates.en';
import { noticeTemplatesAr } from './templates.ar';
import { voice, type VoiceLine } from './voiceOut.ts';
import { startCaptureRouter } from './captureRouter.ts';
import { onCapture } from './captureBus.ts';
import { pushToTalk } from '../awareness/talk.ts';
import {
  HEARTBEAT_MS,
  NO_RETRY,
  linkView,
  nextStep,
  refreshRetry,
  type LinkSnapshot,
  type LinkView,
  type RetryState,
} from './linkMachine.ts';

const REFRESH_WAIT_MS = 4000; // a refresh waits this long for "connecting" to settle
const KEEP_KEY = 'glassesKeepConnected';

class LinkManager {
  private snap: LinkSnapshot = getLinkState();
  private retry: RetryState = NO_RETRY;
  private openedAt: number | null = null;
  private appActive = AppState.currentState === 'active';
  private started = false;
  private busy = false;
  private again = false;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<() => void>();
  private keepInBackground = true;
  private keepLoaded = false;
  private askedNotifications = false;
  private notices: NoticeState = INITIAL_NOTICES;

  start(): () => void {
    if (this.started) return () => {};
    this.started = true;
    const link = addLinkListener((s) => {
      this.snap = s;
      void this.step();
    });
    const app = AppState.addEventListener('change', (s: AppStateStatus) => {
      this.appActive = s === 'active';
      if (this.appActive) this.retry = refreshRetry(); // back in the app: try at once
      void this.step(true);
    });
    this.heartbeat = setInterval(() => void this.step(true), HEARTBEAT_MS);
    void this.loadKeep().then(() => this.step(true));
    return () => {
      link.remove();
      app.remove();
      if (this.heartbeat) clearInterval(this.heartbeat);
      if (this.retryTimer) clearTimeout(this.retryTimer);
      this.heartbeat = null;
      this.retryTimer = null;
      this.started = false;
    };
  }

  snapshot(): LinkSnapshot {
    return this.snap;
  }

  view(): LinkView {
    return linkView(this.snap, this.retry);
  }

  keepsConnectedInBackground(): boolean {
    return this.keepInBackground;
  }

  backgroundServiceRunning(): boolean {
    return isLinkKeptAlive();
  }

  async setKeepInBackground(on: boolean): Promise<void> {
    this.keepInBackground = on;
    await Storage.setItem(KEEP_KEY, on ? '1' : '0').catch(() => {});
    await this.syncKeepAlive();
    this.notify();
  }

  private async loadKeep() {
    try {
      const v = await Storage.getItem(KEEP_KEY);
      if (v === '0') this.keepInBackground = false;
    } catch {
      // default: on
    }
    this.keepLoaded = true;
  }

  // Start the keep-connected service while the glasses are approved (Android allows starting it
  // only from the foreground); stop it when they are not, or the setting is off.
  private async syncKeepAlive() {
    if (Platform.OS !== 'android' || !this.keepLoaded) return;
    const want = this.keepInBackground && this.snap.initialized && this.snap.registered;
    const running = isLinkKeptAlive();
    if (want && !running && this.appActive) {
      await this.askNotificationsOnce();
      await linkKeepAlive(true).catch(() => false);
    } else if (!want && running) {
      await linkKeepAlive(false).catch(() => false);
    }
  }

  // Android 13+: the "Connected to your glasses" notification needs permission (the service runs
  // either way; without it the notification is just hidden).
  private async askNotificationsOnce() {
    if (this.askedNotifications || Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
    this.askedNotifications = true;
    const permission = 'android.permission.POST_NOTIFICATIONS' as any;
    try {
      if (!(await PermissionsAndroid.check(permission))) await PermissionsAndroid.request(permission);
    } catch {
      // ignore
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // Real check now, and retry at once if the link is down.
  async refresh(): Promise<LinkView> {
    this.retry = refreshRetry();
    await this.step(true);
    const until = Date.now() + REFRESH_WAIT_MS;
    while (this.view().status === 'connecting' && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 250));
      this.snap = getLinkState();
    }
    this.notify();
    return this.view();
  }

  // Wanted whenever the glasses are approved; closing happens only when they are not.
  private wanted(): boolean {
    return true;
  }

  // One step of the policy. Steps never overlap; a step asked for while one runs runs after it.
  private async step(fresh = false): Promise<void> {
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    try {
      if (fresh) this.snap = getLinkState();
      const now = Date.now();
      const { action, retry } = nextStep(this.snap, this.retry, now, this.wanted(), this.openedAt);
      this.retry = retry;
      if (action === 'open' && !this.appActive) {
        this.retry = { attempt: retry.attempt - 1, nextAt: null }; // try again when back in the app
      } else if (action === 'open') {
        this.openedAt = now;
        await linkOpen().catch(() => false);
        this.snap = getLinkState();
      } else if (action === 'close') {
        this.openedAt = null;
        await linkClose().catch(() => {});
        this.snap = getLinkState();
      }
      if (this.snap.session === 'STARTED' || this.snap.session === 'PAUSED') this.openedAt = null;
      await this.syncKeepAlive();
      this.checkNotices();
      this.scheduleRetry();
      this.notify();
    } finally {
      this.busy = false;
    }
    if (this.again) {
      this.again = false;
      void this.step();
    }
  }

  // Backoff shorter than the heartbeat: wake up exactly when the next open is due.
  private scheduleRetry() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    if (this.retry.nextAt === null) return;
    this.retryTimer = setTimeout(() => void this.step(true), Math.max(0, this.retry.nextAt - Date.now()) + 20);
  }

  // "Glasses disconnected / connected / battery low", spoken through the voice queue.
  private checkNotices() {
    if (this.snap.session === 'STARTED' || this.snap.session === 'PAUSED' || this.snap.registered) {
      const summary = summarize(getState());
      const { state, notices } = nextNotices(
        this.notices,
        { link: this.view().status, battery: summary.batteryPercent, charging: summary.charging },
        Date.now(),
      );
      this.notices = state;
      for (const n of notices) void speakNotice(n);
    }
  }

  private notify() {
    for (const l of this.listeners) l();
  }
}

export const linkManager = new LinkManager();

// Mounted once at the app root (App.js), next to IncomingCallWatcher.
export function GlassesLinkKeeper(): null {
  useEffect(() => linkManager.start(), []);
  // The capture button works app-wide (whatever screen is open).
  useEffect(() => startCaptureRouter(), []);
  // Short press outside a call: describe the surroundings (camera on only for the picture).
  // Short press outside a call: push-to-talk (ask a question; nothing said = describe the scene).
  useEffect(() => onCapture((e) => (e === 'describe' ? void pushToTalk() : undefined)), []);
  return null;
}

export function useGlassesLink(): { view: LinkView; snapshot: LinkSnapshot; refresh: () => Promise<LinkView>; refreshing: boolean } {
  const [, force] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => linkManager.subscribe(() => force((x) => x + 1)), []);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      return await linkManager.refresh();
    } finally {
      setRefreshing(false);
    }
  }, []);
  return { view: linkManager.view(), snapshot: linkManager.snapshot(), refresh, refreshing };
}

// A glasses screen came into view: check the connection right away (quietly, no spinner), so the
// status is fresh without pulling down. The heartbeat keeps checking every HEARTBEAT_MS after that.
export function useCheckGlassesOnFocus(): void {
  useFocusEffect(
    useCallback(() => {
      void linkManager.refresh();
    }, []),
  );
}

// Only where someone listens on the glasses: the wearer's phone, or Glasses Mode switched on.
async function speakNotice(n: Notice): Promise<void> {
  const settings = await loadSettings().catch(() => getSettings());
  const listening = settings.wearerPhone || (await getGlassesMode().catch(() => false));
  if (!listening) return;
  const langs: Array<'en' | 'ar'> = settings.speech === 'both' ? ['en', 'ar'] : [settings.speech === 'ar' ? 'ar' : 'en'];
  const lines: VoiceLine[] = langs.map((lang) => {
    const t = lang === 'ar' ? noticeTemplatesAr : noticeTemplatesEn;
    const text = n.kind === 'lowBattery' ? t.lowBattery(n.percent) : n.kind === 'disconnected' ? t.disconnected() : t.reconnected();
    return { lang, text };
  });
  await voice.say({ priority: 'system', source: 'glasses', lines, earcon: 'glasses', dedupeKey: `notice:${n.kind}`, ttlMs: 15_000 });
}
