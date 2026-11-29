// Runs the awareness loop: camera frame -> proxy -> validated analysis -> event rules -> speech.
// Failure states are always spoken (failureMonitor). Demo mode lowers hazard confirmation to one
// frame and is announced and labelled; every announcement is logged for the demo/test record.
import { analyzeFrame, checkProxy, describeFrame, type AnalyzeResult } from './visionClient.ts';
import { initialEngineState, languagesOf, processFrame, type Announcement, type EngineState, type SpokenLine } from './eventEngine.ts';
import { initialFailureState, onHealth, onOutcome, RECHECK_MS, type FailureOutput, type FailureState } from './failureMonitor.ts';
import type { Phrases, SpeechLanguage } from './phrases.en.ts';
import { prepareArabic, translateToArabic } from '../../modules/tapy-glasses';
import { phrasesFor } from './phrases.ts';
import { announcer } from './announcer.ts';
import type { CameraErrorReason, CameraSource, FrameAnalysis } from './types.ts';
import type { Detection } from './onDevice/detections.ts';
import { INITIAL_SAFETY, stepSafety, type SafetyState } from './safety.ts';
import { diag } from '../glasses/diag.ts';
import { describeRoom, startHandsFree, stopHandsFree } from './talk.ts';
import { loadSettings } from './amanSettings.ts';

// Results for frames captured longer ago than this describe a scene that has moved on.
const STALE_MS = 6000;
const LOCAL_STALE_MS = 1500;
const LOCAL_FRESH_MS = 3000; // on-device layer counts as live if it answered this recently
const LOG_SIZE = 20;
// Arabic scene translation normally takes ~0.1 s; never hold the spoken answer longer than this.
const TRANSLATE_WAIT_MS = 800;
// The cloud and on-device layers can both see the same hazard; say it once.
const SAME_URGENT_MS = 5000;

export type LogEntry = {
  at: number;
  priority: Announcement['priority'] | 'system' | 'immediate' | 'approaching';
  text: string;
  confidence?: number;
  latencyMs?: number;
};

export type AwarenessStats = {
  running: boolean;
  paused: boolean; // waiting for the connection to come back
  framesPerMinute: number;
  // Fast on-device checks in the last minute (0 = that layer is not running).
  localPerMinute: number;
  lastRoundTripMs: number | null;
  lastUpstreamMs: number | null;
  lastAnalysis: FrameAnalysis | null;
  lastError: string | null;
  cameraError: CameraErrorReason | null;
  proxy: 'unknown' | 'ok' | 'down';
  mock: boolean;
  model: string | null;
  demoMode: boolean;
  autoDescribe: boolean;
  log: LogEntry[];
};

const INITIAL: AwarenessStats = {
  running: false,
  paused: false,
  framesPerMinute: 0,
  localPerMinute: 0,
  lastRoundTripMs: null,
  lastUpstreamMs: null,
  lastAnalysis: null,
  lastError: null,
  cameraError: null,
  proxy: 'unknown',
  mock: false,
  model: null,
  demoMode: false,
  autoDescribe: true,
  log: [],
};

export class AwarenessController {
  private stats: AwarenessStats = { ...INITIAL };
  private analyzedAt: number[] = [];
  private listeners = new Set<(stats: AwarenessStats) => void>();
  private unsubscribe: Array<() => void> = [];
  private engine: EngineState = initialEngineState();
  // Fast on-device layer (glasses): its own event-rule state; obstacles and people only.
  private localEngine: EngineState = initialEngineState();
  private localAt = 0;
  private localTimes: number[] = [];
  private localShownAt = 0;
  private failure: FailureState = initialFailureState();
  private healthTimer: ReturnType<typeof setInterval> | null = null;
  // Capture time of the newest frame whose result was used. With several analyses in flight an
  // older frame can answer last; its result is dropped so a stale scene never overrides a newer one.
  private newestUsedFrame = 0;
  private lastUrgent: { text: string; at: number } | null = null;
  // Safety layer (safety.ts): named, distance-based warnings from the on-device detector.
  private safety: SafetyState = INITIAL_SAFETY;

  // Spoken language: 'en', 'ar', or 'both' (English, then Arabic straight after).
  // Warnings come from fixed templates in each language; scene captions are translated on the phone.
  private language: SpeechLanguage = 'en';

  setLanguage(language: SpeechLanguage) {
    this.language = language;
  }

  getLanguage(): SpeechLanguage {
    return this.language;
  }

  private lines(pick: (p: Phrases) => string): SpokenLine[] {
    return languagesOf(this.language).map((lang) => ({ lang, text: pick(phrasesFor(lang)) }));
  }

  // English caption -> the lines to speak. Arabic is translated on-device; if that is not
  // available yet the English caption is spoken alone (never silent).
  private async sceneLines(scene: string): Promise<SpokenLine[]> {
    const langs = languagesOf(this.language);
    const out: SpokenLine[] = [];
    for (const lang of langs) {
      if (lang === 'en') out.push({ lang, text: scene });
      else {
        const ar = await Promise.race([
          translateToArabic(scene),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), TRANSLATE_WAIT_MS)),
        ]);
        if (ar) out.push({ lang: 'ar', text: ar });
      }
    }
    return out.length ? out : [{ lang: 'en', text: scene }];
  }

  constructor(private source: CameraSource) {
    void announcer.preload();
  }

  subscribe(listener: (stats: AwarenessStats) => void) {
    this.listeners.add(listener);
    listener(this.stats);
    return () => this.listeners.delete(listener);
  }

  getStats() {
    return this.stats;
  }

  setDemoMode(on: boolean) {
    this.update({ demoMode: on });
    if (this.stats.running) this.say('system', (p) => (on ? p.demoOn : p.demoOff));
  }

  setAutoDescribe(on: boolean) {
    this.update({ autoDescribe: on });
  }

  async start() {
    if (this.stats.running) return;
    this.engine = initialEngineState();
    this.localEngine = initialEngineState();
    this.localAt = 0;
    this.failure = initialFailureState();
    this.newestUsedFrame = 0;
    // Arabic model ready before the first description (instant if already on the phone).
    if (this.language !== 'en') void prepareArabic();
    const health = await checkProxy();
    if (health.minIntervalMs) this.source.setMinIntervalMs?.(health.minIntervalMs);
    this.source.setMaxInFlight?.(health.maxInFlight ?? 1);
    this.update({
      running: true,
      paused: false,
      cameraError: null,
      lastError: null,
      lastAnalysis: null,
      proxy: health.ok ? 'ok' : 'down',
      mock: health.mock === true,
      model: health.model ?? null,
    });
    this.previousFrame = null;
    this.previousForModel = (health.model ?? '').startsWith('muse');
    const demo = this.stats.demoMode;
    this.say('system', (p) => (demo ? `${p.awarenessOn} ${p.demoOn}` : p.awarenessOn));
    // ROOM level first: "You're in a living room. Sofa on your left…" (talk.ts).
    void describeRoom();
    // Hands-free questions while Awareness is on (talk.ts), unless switched off in settings.
    void loadSettings().then((s) => {
      if (s.handsFree && this.stats.running) startHandsFree();
    });
    if (!health.ok) this.applyFailure(onHealth(this.failure, false));
    this.unsubscribe = [
      this.source.onFrame((frame, timestamp) => this.handleFrame(frame, timestamp)),
      this.source.onError((reason) => this.handleCameraError(reason)),
      ...(this.source.onLocalAnalysis ? [this.source.onLocalAnalysis((a, t, d) => this.handleLocal(a, t, d))] : []),
    ];
    await this.source.start();
  }

  stop(spoken = true) {
    const wasRunning = this.stats.running;
    this.source.stop();
    this.unsubscribe.forEach((fn) => fn());
    this.unsubscribe = [];
    this.analyzedAt = [];
    this.previousFrame = null;
    this.stopHealthChecks();
    announcer.stop();
    stopHandsFree();
    this.localTimes = [];
    this.update({ running: false, paused: false, framesPerMinute: 0, localPerMinute: 0 });
    if (spoken && wasRunning) this.say('system', (p) => p.awarenessOff);
  }

  private describing = false;
  // Last frame sent for analysis (memory only), sent along with the next one so the model sees movement.
  private previousFrame: { jpeg: string; at: number } | null = null;
  private previousForModel = false;

  // "What's in front of me?" Looks at a FRESH frame right now (Muse Spark or Azure through the
  // proxy) instead of the last cloud result, which can be seconds old. Returns the text to show
  // at once; onText gets the answer when it arrives. Falls back to the last scene if the fresh
  // look fails or takes too long.
  describe(onText?: (text: string) => void): string {
    if (!this.stats.running) return 'Start awareness first.';
    if (!this.source.grabFrame || this.stats.paused) return this.describeLast();
    if (this.describing) return 'Looking…';
    this.describing = true;
    announcer.tick(); // "working on it"
    void (async () => {
      try {
        const frame = await this.source.grabFrame!();
        const result = frame ? await describeFrame(frame, this.language) : null;
        if (!this.stats.running) return;
        if (!result || !result.ok) {
          onText?.(this.describeLast());
          return;
        }
        const lines: SpokenLine[] = [];
        for (const lang of languagesOf(this.language)) {
          if (lang === 'en' && result.en) lines.push({ lang, text: result.en });
          if (lang === 'ar') {
            const ar = result.ar ?? (result.en ? (await this.sceneLines(result.en)).find((l) => l.lang === 'ar')?.text : null);
            if (ar) lines.push({ lang: 'ar', text: ar });
          }
        }
        if (lines.length === 0) lines.push({ lang: 'en', text: result.en || result.ar || '' });
        this.speakLines('system', lines, { latencyMs: result.roundTripMs });
        onText?.(lines.map((l) => l.text).join('\n'));
      } finally {
        this.describing = false;
      }
    })();
    return 'Looking…';
  }

  // Old behaviour: the last cloud scene (or "I'm not sure.").
  private describeLast(): string {
    const scene = this.stats.lastAnalysis?.scene;
    const known = !!scene && !this.stats.paused;
    if (!known) {
      this.say('system', (p) => p.notSure);
      return phrasesFor(languagesOf(this.language)[0]).notSure;
    }
    void this.sceneLines(scene).then((lines) => this.speakLines('system', lines));
    return scene;
  }

  // Also called by the screen when camera permission is refused before the loop starts.
  handleCameraError(reason: CameraErrorReason) {
    this.update({ cameraError: reason });
    this.stop(false);
    this.say('system', (p) => p.cameraOff);
  }

  private say(priority: LogEntry['priority'], pick: (p: Phrases) => string, extra: Partial<LogEntry> = {}) {
    this.speakLines(priority, this.lines(pick), extra);
  }

  private logSpoken(priority: LogEntry['priority'], text: string, extra: Partial<LogEntry> = {}) {
    const entry: LogEntry = { at: Date.now(), priority, text, ...extra };
    this.update({ log: [entry, ...this.stats.log].slice(0, LOG_SIZE) });
  }

  private speakLines(priority: LogEntry['priority'], lines: SpokenLine[], extra: Partial<LogEntry> = {}) {
    if (priority === 'urgent') {
      const text = lines[0]?.text ?? '';
      const now = Date.now();
      if (this.lastUrgent && this.lastUrgent.text === text && now - this.lastUrgent.at < SAME_URGENT_MS) return;
      this.lastUrgent = { text, at: now };
    }
    announcer.sayLines(priority, lines);
    const text = lines.map((l) => l.text).join(' / ');
    const entry: LogEntry = { at: Date.now(), priority, text, ...extra };
    console.log('AWARENESS_EVENT', JSON.stringify(entry));
    this.update({ log: [entry, ...this.stats.log].slice(0, LOG_SIZE) });
  }

  // On-device detections (several a second, no network): obstacle ahead and people. Same event
  // rules and template lines as the cloud. While this layer is live, the cloud only adds stairs
  // and the scene description, so nothing is said twice.
  private handleLocal(analysis: FrameAnalysis, timestamp: number, detections?: Detection[]) {
    if (!this.stats.running || this.stats.paused) return;
    const nowMs = Date.now();
    this.localAt = nowMs;
    this.localTimes.push(nowMs);
    if (nowMs - this.localShownAt > 1000) {
      this.localShownAt = nowMs;
      this.localTimes = this.localTimes.filter((t) => nowMs - t < 60_000);
      this.update({ localPerMinute: this.localTimes.length });
    }
    if (Date.now() - timestamp > LOCAL_STALE_MS) return; // a warning must be about now
    if (detections) {
      // SAFETY layer: only objects in the walking path within WARN_DISTANCE_M, named, with metres
      // and a direction; tiers approaching / immediate; no repeats (safety.ts). It replaces the
      // generic "Stop. Obstacle ahead." and "someone is coming" lines for what it can see.
      const r = stepSafety(this.safety, detections, Date.now());
      this.safety = r.state;
      const w = r.warning;
      if (w) {
        const lines = languagesOf(this.language).map((lang) => ({ lang, text: lang === 'ar' ? w.ar : w.en }));
        announcer.sayLines(w.tier, lines, () =>
          diag('[safety]', w.tier, w.object.label, `${w.object.distanceM} m`, w.object.position, 'capture→speech', Date.now() - timestamp, 'ms'),
        );
        this.logSpoken(w.tier, lines.map((l) => l.text).join(' / '), { confidence: w.object.score, latencyMs: Date.now() - timestamp });
      }
      analysis = { ...analysis, events: analysis.events.filter((e) => e.type !== 'obstacle_ahead' && e.type !== 'person_approaching') };
    }
    const { state, announcements } = processFrame(this.localEngine, analysis, Date.now(), {
      demoMode: this.stats.demoMode,
      autoDescribe: false,
      language: this.language,
    });
    this.localEngine = state;
    for (const a of announcements) {
      this.speakLines(a.priority, a.lines, { confidence: a.event?.confidence, latencyMs: Date.now() - timestamp });
    }
  }

  private async handleFrame(frame: string, timestamp: number) {
    if (!this.stats.running || this.stats.paused) return; // paused: no frames leave the phone
    // Only Muse Spark reads the earlier frame; for Azure it would just double the upload.
    const previous =
      this.previousForModel && this.previousFrame && timestamp - this.previousFrame.at < 4000 && timestamp > this.previousFrame.at
        ? this.previousFrame.jpeg
        : null;
    this.previousFrame = { jpeg: frame, at: timestamp };
    const result = await analyzeFrame(frame, previous);
    if (!this.stats.running) return; // stopped while the request was in flight
    this.record(result);

    let outcome = onOutcome(this.failure, result.ok ? { ok: true, roundTripMs: result.roundTripMs } : result);
    // A timeout can also mean the proxy is gone (adb reverse keeps the socket open).
    if (!result.ok && result.kind === 'timeout') {
      const health = await checkProxy();
      if (!health.ok) outcome = onHealth(this.failure, false);
    }
    this.applyFailure(outcome);

    if (!result.ok) return;
    if (timestamp <= this.newestUsedFrame) return; // a newer frame already answered
    this.newestUsedFrame = timestamp;
    if (Date.now() - this.localAt < LOCAL_FRESH_MS) {
      // The on-device layer covers people; keep the cloud's obstacles (walls, glass, tables the
      // detector can't see), stairs and scene.
      result.analysis = {
        ...result.analysis,
        events: result.analysis.events.filter((e) => e.type === 'stairs'),
      };
    }
    this.update({ lastAnalysis: result.analysis }); // what "What's in front of me?" reads
    if (Date.now() - timestamp > STALE_MS) return; // too old to warn about
    const { state, announcements } = processFrame(this.engine, result.analysis, Date.now(), {
      demoMode: this.stats.demoMode,
      autoDescribe: this.stats.autoDescribe,
      language: this.language,
    });
    this.engine = state;
    for (const a of announcements) {
      const extra = { confidence: a.event?.confidence, latencyMs: Date.now() - timestamp };
      if (a.priority === 'scene') void this.sceneLines(a.text).then((lines) => this.speakLines('scene', lines, extra));
      else this.speakLines(a.priority, a.lines, extra);
    }
  }

  private applyFailure({ state, output }: { state: FailureState; output: FailureOutput }) {
    this.failure = state;
    if (output.say === 'noConnection') this.say('system', (p) => p.noConnection);
    if (output.say === 'backOnline') this.say('system', (p) => p.backOnline);
    if (output.say === 'delayed') this.say('system', (p) => p.delayed);
    if (output.tick) announcer.tick();
    if (output.pause && !this.stats.paused) {
      this.update({ paused: true, proxy: 'down' });
      this.startHealthChecks();
    }
    if (output.say === 'backOnline') {
      this.update({ paused: false, proxy: 'ok' });
      this.stopHealthChecks();
    }
  }

  private startHealthChecks() {
    if (this.healthTimer) return;
    this.healthTimer = setInterval(async () => {
      if (!this.stats.running) return this.stopHealthChecks();
      const health = await checkProxy();
      this.applyFailure(onHealth(this.failure, health.ok));
    }, RECHECK_MS);
  }

  private stopHealthChecks() {
    if (this.healthTimer) clearInterval(this.healthTimer);
    this.healthTimer = null;
  }

  private record(result: AnalyzeResult) {
    const now = Date.now();
    this.analyzedAt = this.analyzedAt.filter((t) => now - t < 60_000);
    if (result.ok) {
      this.analyzedAt.push(now);
      this.update({
        framesPerMinute: this.analyzedAt.length,
        lastRoundTripMs: result.roundTripMs,
        lastUpstreamMs: result.upstreamMs,
        lastError: null,
        proxy: 'ok',
        mock: result.mock,
      });
    } else {
      this.update({
        framesPerMinute: this.analyzedAt.length,
        lastRoundTripMs: result.roundTripMs,
        lastError: `${result.kind}: ${result.message}`,
      });
      console.warn('Awareness analysis failed', result.kind, result.message);
    }
  }

  private update(patch: Partial<AwarenessStats>) {
    this.stats = { ...this.stats, ...patch };
    for (const listener of this.listeners) listener(this.stats);
  }
}
