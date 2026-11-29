// CONVERSATION layer (P3A), push-to-talk: capture-button short press (outside a call) or the "Ask"
// button on the wearer's phone.
//   earcon → glasses mic on (Bluetooth SCO) → listen once (on-device speech recognition) → mic off
//   → fresh picture (head moved? the NEW frame) → /awareness/ask with the last turns + room
//   description → answer spoken in the glasses (system priority: safety warnings interrupt it and
//   it is replayed after).
// Silence (nothing said) → describe the scene instead. Server without /ask yet → describe too.
// While listening, AI speech and descriptions are paused (barge-in); warnings still play.
import { setGlassesMic } from '../../modules/tapy-glasses';
import { diag } from '../glasses/diag.ts';
import { listenOnce, stopListening } from '../glasses/voice/listener';
import { voice } from '../glasses/voiceOut.ts';
import { getSettings, loadSettings } from './amanSettings.ts';
import { EMPTY_MEMORY, ROOM_QUESTION, addTurn, historyFor, lastSceneFor, type Memory } from './conversation.ts';
import { captureOneFrame, describeSurroundings } from './describeOnce.ts';
import { PHRASES } from './phrases.en.ts';
import { PHRASES_AR } from './phrases.ar.ts';
import { askAboutFrame } from './visionClient.ts';
import { addressedToTapy } from './addressed.ts';

let memory: Memory = EMPTY_MEMORY;
let busy = false;
let askAvailable: boolean | null = null; // null = not tried yet

const SCO_SETTLE_MS = 700; // the Bluetooth mic needs a moment after switching
// Never wait for the recognizer forever (a phone without on-device speech can hang): stop it.
const LISTEN_HARD_TIMEOUT_MS = 12_000;

async function listenWithTimeout(lang: 'en' | 'ar') {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<{ kind: 'silence' }>((resolve) => {
    timer = setTimeout(() => {
      diag('[talk] recognizer did not answer: stopped');
      stopListening();
      resolve({ kind: 'silence' });
    }, LISTEN_HARD_TIMEOUT_MS);
  });
  try {
    return await Promise.race([listenOnce(lang, { allowNetwork: false }), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function langOf(speech: string): 'en' | 'ar' {
  return speech === 'ar' ? 'ar' : 'en';
}

function sayAnswer(text: string, lang: 'en' | 'ar', startedAt: number, label: string) {
  void voice.say({
    priority: 'system',
    source: 'glasses',
    lines: [{ text, lang }],
    onStart: () => diag('[talk]', label, 'end of question → answer starts', Date.now() - startedAt, 'ms'),
  });
}

function sayPhrase(key: 'noGlasses' | 'noCamera' | 'describeOffline' | 'describeFailed' | 'stillLooking' | 'voiceUnavailable', lang: 'en' | 'ar') {
  void voice.say({ priority: 'system', source: 'glasses', lines: [{ lang, text: (lang === 'ar' ? PHRASES_AR : PHRASES)[key] }] });
}

// Ask about the current view. Returns false when the server has no /ask (fallback to describe).
async function ask(question: string, lang: 'en' | 'ar', startedAt: number): Promise<boolean> {
  const shot = await captureOneFrame();
  if ('fail' in shot) {
    sayPhrase(shot.fail === 'offline' ? 'describeOffline' : shot.fail, lang);
    return true;
  }
  const now = Date.now();
  const result = await askAboutFrame(shot.jpeg, question, historyFor(memory, now), lastSceneFor(memory, now), lang);
  diag('[talk] ask', result.ok ? `ok ${result.roundTripMs} ms` : `failed ${result.message}`);
  if (!result.ok) {
    if (result.notDeployed) {
      askAvailable = false;
      return false;
    }
    sayPhrase('describeFailed', lang);
    return true;
  }
  askAvailable = true;
  memory = addTurn(memory, question, result.answer, Date.now());
  sayAnswer(result.answer, lang, startedAt, 'answer');
  return true;
}

// Push-to-talk: listen for one question, answer it.
export async function pushToTalk(): Promise<void> {
  const settings = await loadSettings().catch(() => getSettings());
  const lang = langOf(settings.speech);
  if (busy) return sayPhrase('stillLooking', lang);
  busy = true;
  // The button while hands-free listening runs: take over the microphone.
  if (listeningNow) stopListening();
  micOn = false;
  let micRoute: string = 'phone';
  try {
    voice.setListening(true); // barge-in: stop the AI mid-sentence; warnings still play
    micRoute = await setGlassesMic(true);
    if (micRoute === 'bluetooth') await new Promise((r) => setTimeout(r, SCO_SETTLE_MS));
    await voice.earcon('glasses'); // "speak now"
    diag('[talk] listening via', micRoute);
    const heard = await listenWithTimeout(lang);
    await setGlassesMic(false);
    micRoute = 'phone';
    voice.setListening(false);
    const endOfSpeech = Date.now();

    if (heard.kind !== 'heard' || !heard.text.trim()) {
      diag('[talk] nothing heard', heard.kind === 'error' ? heard.message : heard.kind);
      // Nothing asked: describe what is in front instead (the button still does something useful).
      busy = false;
      return describeSurroundings();
    }
    const question = heard.text.trim();
    diag('[talk] heard:', question);
    if (askAvailable === false || !(await ask(question, lang, endOfSpeech))) {
      busy = false;
      return describeSurroundings();
    }
  } catch (error: any) {
    diag('[talk] error', error?.message ?? String(error));
    sayPhrase('describeFailed', lang);
  } finally {
    if (micRoute !== 'phone') await setGlassesMic(false);
    voice.setListening(false);
    busy = false;
  }
}

export function cancelTalk() {
  stopListening();
}

// ROOM level, when Awareness starts: "You're in a living room. Sofa on your left…".
export async function describeRoom(): Promise<void> {
  if (busy) return;
  if (askAvailable === false) return describeSurroundings(); // no /ask on the server: describe
  const settings = await loadSettings().catch(() => getSettings());
  const lang = langOf(settings.speech);
  busy = true;
  try {
    // Give the camera a moment to deliver its first frames.
    await new Promise((r) => setTimeout(r, 2500));
    const answered = await ask(ROOM_QUESTION[lang], lang, Date.now());
    if (!answered) {
      // Server without /ask yet: a short spoken description instead.
      busy = false;
      await describeSurroundings();
    }
  } catch (error: any) {
    diag('[talk] room error', error?.message ?? String(error));
  } finally {
    busy = false;
  }
}

export function resetConversation() {
  memory = EMPTY_MEMORY;
}

// ---------------------------------------------------------------- hands-free (no button)
// While Awareness is on, the wearer just asks out loud: Tapy listens whenever it is quiet
// (glasses mic), answers questions about the surroundings (addressed.ts decides; chatter and its
// own echo are ignored), and stops listening the moment it has to speak (warnings first).

let handsFree = false;
let loopRunning = false;
let micOn = false;
let listeningNow = false;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function releaseMic() {
  if (!micOn) return;
  micOn = false;
  await setGlassesMic(false);
}

export function isHandsFree(): boolean {
  return handsFree;
}

export function startHandsFree(): void {
  if (handsFree) return;
  handsFree = true;
  voice.beforeSpeak = () => {
    if (listeningNow) stopListening();
    void releaseMic();
  };
  diag('[talk] hands-free on');
  void handsFreeLoop();
}

export function stopHandsFree(): void {
  if (!handsFree) return;
  handsFree = false;
  voice.beforeSpeak = null;
  if (listeningNow) stopListening();
  void releaseMic();
  diag('[talk] hands-free off');
}

async function handsFreeLoop() {
  if (loopRunning) return;
  loopRunning = true;
  let errors = 0;
  try {
    while (handsFree) {
      // Quiet first: never listen while Tapy speaks (or just spoke), or while answering.
      if (busy || voice.isBusy('info') || Date.now() - voice.lastSpokenAt < 700) {
        await sleep(400);
        continue;
      }
      const settings = await loadSettings().catch(() => getSettings());
      const lang = langOf(settings.speech);
      if (!micOn) {
        micOn = (await setGlassesMic(true)) === 'bluetooth';
        if (micOn) await sleep(SCO_SETTLE_MS);
      }
      listeningNow = true;
      const heard = await listenWithTimeout(lang);
      listeningNow = false;
      if (!handsFree) break;

      if (heard.kind === 'error') {
        errors += 1;
        diag('[talk] hands-free listen error', heard.reason, heard.message);
        if (errors >= 3) {
          // No speech recognition on this phone (or no microphone permission): stop trying.
          diag('[talk] hands-free stopped after repeated errors');
          sayPhrase('voiceUnavailable', lang);
          stopHandsFree();
          break;
        }
        await sleep(2000);
        continue;
      }
      errors = 0;
      if (heard.kind !== 'heard') continue; // silence: listen again

      const decision = addressedToTapy(heard.text, Date.now() - voice.lastSpokenAt < 8000 ? voice.lastSpokenText : null);
      diag('[talk] heard (hands-free):', heard.text, '→', decision.ask ? `ask: ${decision.question}` : `ignored (${decision.why})`);
      if (!decision.ask) continue;

      await releaseMic(); // the answer plays on the glasses speaker
      const endOfSpeech = Date.now();
      busy = true;
      try {
        void voice.earcon('aware'); // "got it"
        const answered = askAvailable === false ? false : await ask(decision.question, lang, endOfSpeech);
        if (!answered) {
          busy = false;
          await describeSurroundings();
        }
      } finally {
        busy = false;
      }
    }
  } catch (error: any) {
    diag('[talk] hands-free error', error?.message ?? String(error));
  } finally {
    listeningNow = false;
    await releaseMic();
    loopRunning = false;
  }
}
