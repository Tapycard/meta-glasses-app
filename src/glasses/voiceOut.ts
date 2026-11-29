// The ONE place Tapy speaks (Awareness, watch alerts, voice answers, call prompts, glasses notices).
// Policy lives in voiceQueue.ts (pure, tested); this file plays: earcon → short gap → speech.
//
// Where it plays: Android sends speech to the phone's current media output. While the Meta glasses
// are connected as the phone's Bluetooth audio device that is the glasses; otherwise the phone
// speaker (the fallback). getAudioOutput() reports which one, for the screen and the logs.
import { AccessibilityInfo } from 'react-native';
import { Audio } from 'expo-av';
import * as Speech from 'expo-speech';
import { getAudioOutput, type AudioOutput } from '../../modules/tapy-glasses';
import {
  EMPTY_QUEUE,
  busyAtOrAbove,
  clearSource,
  enqueue,
  finished,
  type QueueResult,
  type QueueState,
  type VoiceItem,
  type VoiceLine,
  type VoicePriority,
  type VoiceSource,
} from './voiceQueue.ts';
import { diag } from './diag.ts';
import { pickVoice, type TtsVoice, type VoiceLang } from './voicePick.ts';
import { getSettings, loadSettings, onSettingsChange } from '../awareness/amanSettings.ts';

export type { VoiceLine, VoicePriority, VoiceSource } from './voiceQueue.ts';

// Installed text-to-speech voices (read once) and the voice used per language.
let installed: TtsVoice[] = [];
let installedLoad: Promise<TtsVoice[]> | null = null;
const chosen: Record<VoiceLang, string | null> = { en: null, ar: null };

export function loadVoices(): Promise<TtsVoice[]> {
  if (!installedLoad) {
    installedLoad = Speech.getAvailableVoicesAsync()
      .then((list) => {
        installed = list.map((x) => ({ identifier: x.identifier, name: x.name, quality: String(x.quality), language: x.language }));
        refreshChosen();
        diag('[voice] voices', installed.length, 'en →', chosen.en, 'ar →', chosen.ar);
        return installed;
      })
      .catch(() => {
        installedLoad = null; // engine not ready yet: try again next time
        return installed;
      });
  }
  return installedLoad;
}

function refreshChosen() {
  const s = getSettings();
  chosen.en = pickVoice(installed, 'en', s.voiceEn);
  chosen.ar = pickVoice(installed, 'ar', s.voiceAr);
}

export function currentVoice(lang: VoiceLang): string | null {
  return chosen[lang];
}

onSettingsChange(() => refreshChosen());
void loadSettings().then(() => loadVoices());

export type Earcon = 'glasses' | 'urgent' | 'aware' | 'tick';

const SOURCES: Record<Earcon, number> = {
  glasses: require('../../assets/glasses/earcon.wav'),
  urgent: require('../../assets/awareness/urgent.wav'),
  aware: require('../../assets/awareness/aware.wav'),
  tick: require('../../assets/awareness/tick.wav'),
};

// Gap after an earcon so speech does not start on top of it (earcons are < 0.5 s).
const EARCON_GAP_MS: Record<Earcon, number> = { glasses: 300, urgent: 380, aware: 220, tick: 0 };

export type SayOptions = {
  priority: VoicePriority;
  source: VoiceSource;
  lines: VoiceLine[];
  earcon?: Earcon | null;
  dedupeKey?: string;
  ttlMs?: number; // drop if it has not started within this time
  onStart?: () => void; // when it actually starts (vibration, toasts)
  // TalkBack / VoiceOver on: let the screen reader say it instead of a second voice.
  screenReader?: boolean;
  rate?: number; // speech rate (1 = normal); immediate warnings are said faster
};

export type SayResult = 'spoken' | 'dropped' | 'interrupted';

type Pending = { opts: SayOptions; resolve: (r: SayResult) => void };

class VoiceOut {
  private state: QueueState = EMPTY_QUEUE;
  private pending = new Map<number, Pending>();
  private sounds: Partial<Record<Earcon, Audio.Sound>> = {};
  private nextId = 1;
  private screenReaderOn = false;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  lastOutput: AudioOutput = { route: 'phone', name: null };
  // Push-to-talk: while the user speaks, only safety warnings and call prompts are said.
  private listening = false;
  // Hands-free listening (talk.ts): stop the microphone whenever Tapy is about to speak, so the
  // recognizer never hears Tapy's own voice and speech goes back to the glasses speaker.
  beforeSpeak: (() => void) | null = null;
  // Tapy's last sentence (to ignore its own echo in what the microphone hears).
  lastSpokenText: string | null = null;
  lastSpokenAt = 0;

  setListening(on: boolean) {
    this.listening = on;
    if (!on) return;
    // Barge-in: stop the AI / descriptions mid-sentence (not warnings or call prompts).
    const cur = this.state.current;
    if (cur && (cur.priority === 'system' || cur.priority === 'info')) this.stopSource(cur.source);
  }

  constructor() {
    AccessibilityInfo.isScreenReaderEnabled().then((on) => (this.screenReaderOn = on)).catch(() => {});
    AccessibilityInfo.addEventListener('screenReaderChanged', (on) => (this.screenReaderOn = on));
  }

  async preload() {
    await Promise.all(
      (Object.keys(SOURCES) as Earcon[]).map(async (name) => {
        if (this.sounds[name]) return;
        try {
          const { sound } = await Audio.Sound.createAsync(SOURCES[name]);
          this.sounds[name] = sound;
        } catch (error) {
          console.warn('[voice] earcon failed to load', name, error);
        }
      }),
    );
  }

  async earcon(name: Earcon) {
    if (!this.sounds[name]) await this.preload();
    try {
      await this.sounds[name]?.replayAsync();
    } catch (error) {
      console.warn('[voice] earcon failed', name, error);
    }
  }

  // Queue a line; resolves when it was spoken, dropped (duplicate / stale / busy) or interrupted for good.
  say(opts: SayOptions): Promise<SayResult> {
    if (opts.lines.length === 0) return Promise.resolve('dropped');
    if (this.listening && (opts.priority === 'system' || opts.priority === 'info')) return Promise.resolve('dropped');
    const item: VoiceItem = {
      id: this.nextId++,
      priority: opts.priority,
      source: opts.source,
      lines: opts.lines,
      dedupeKey: opts.dedupeKey,
      expiresAt: opts.ttlMs !== undefined ? Date.now() + opts.ttlMs : undefined,
    };
    return new Promise<SayResult>((resolve) => {
      this.pending.set(item.id, { opts, resolve });
      this.apply(enqueue(this.state, item));
    });
  }

  // Stop and forget everything from one source (Awareness stopped, call ended…).
  stopSource(source: VoiceSource) {
    this.apply(clearSource(this.state, source, Date.now()));
  }

  // Something at this priority or higher is playing now.
  isBusy(priority: VoicePriority = 'info'): boolean {
    return busyAtOrAbove(this.state, priority);
  }

  output(): AudioOutput {
    return getAudioOutput();
  }

  private apply(result: QueueResult) {
    this.state = result.state;
    for (const d of result.dropped) this.settle(d.id, 'dropped');
    const e = result.effect;
    if (e.kind === 'interrupt' || e.kind === 'stop') this.halt();
    if (e.kind === 'play' || e.kind === 'interrupt') this.play(e.item);
  }

  private settle(id: number, r: SayResult) {
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    p.resolve(r);
  }

  private halt() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    Speech.stop();
  }

  private later(fn: () => void, ms: number) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  private isCurrent(id: number) {
    return this.state.current?.id === id;
  }

  private done(id: number) {
    if (!this.isCurrent(id)) return; // interrupted earlier: its result is handled by the queue
    this.settle(id, 'spoken');
    this.apply(finished(this.state, Date.now(), id));
  }

  private play(item: VoiceItem) {
    const p = this.pending.get(item.id);
    const opts = p?.opts;
    this.lastOutput = getAudioOutput();
    diag(`[voice] ${item.priority}/${item.source} → ${this.lastOutput.route}${this.lastOutput.name ? ` (${this.lastOutput.name})` : ''}`);
    opts?.onStart?.();
    this.beforeSpeak?.();
    this.lastSpokenText = item.lines.map((l) => l.text).join(' ');
    this.lastSpokenAt = Date.now();

    if (opts?.screenReader && this.screenReaderOn) {
      const text = item.lines.map((l) => l.text).join(' ');
      AccessibilityInfo.announceForAccessibility(text);
      // No "finished" callback from the screen reader: estimate ~14 characters a second.
      this.later(() => this.done(item.id), Math.min(8000, 600 + text.length * 70));
      return;
    }

    const earcon = opts?.earcon ?? null;
    if (earcon) void this.earcon(earcon);
    const speakFrom = (i: number) => {
      if (!this.isCurrent(item.id)) return;
      const line = item.lines[i];
      const next = i + 1 < item.lines.length ? () => speakFrom(i + 1) : () => this.done(item.id);
      const lang: VoiceLang = line.lang === 'ar' ? 'ar' : 'en';
      Speech.speak(line.text, {
        language: lang === 'ar' ? 'ar-AE' : 'en-US',
        voice: chosen[lang] ?? undefined,
        rate: opts?.rate ?? 1.0,
        onDone: next,
        onError: next,
        // onStopped: we stopped it (interrupt / stopSource); the queue already moved on.
      });
    };
    const gap = earcon ? EARCON_GAP_MS[earcon] : 0;
    if (gap > 0) this.later(() => speakFrom(0), gap);
    else speakFrom(0);
  }
}

export const voice = new VoiceOut();
