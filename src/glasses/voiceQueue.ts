// One queue for everything Tapy says (glasses speaker first, phone speaker when the glasses are not
// the audio output). Pure and unit-tested; voiceOut.ts plays what this decides.
//
// Priorities (high → low):
//   immediate  "Stop. Chair directly ahead." (safety layer, < 1 m): interrupts EVERYTHING
//   call    family call prompts ("Family is calling…")
//   safety  SOS / fall alerts, "Stop. Obstacle ahead."
//   system  connection warnings, glasses battery, errors, answers the user asked for
//   info    awareness descriptions ("Someone is waving…", scene)
// Rules:
//   - A higher priority interrupts a lower one. An interrupted call/safety/system line is played
//     again afterwards; an interrupted info line is dropped (it is stale by then).
//   - Otherwise lines wait in priority order, first come first served within a priority.
//   - Info never queues behind anything: dropped when something is playing (no stale backlog),
//     unless queueInfo is set (e.g. an answer to "What's in front of me?" uses system instead).
//   - Same dedupeKey already playing or waiting: the new one is dropped.
//   - Waiting lines past expiresAt are dropped when their turn comes.

export type VoicePriority = 'immediate' | 'call' | 'safety' | 'system' | 'info';
export type VoiceSource = 'call' | 'alerts' | 'voice' | 'awareness' | 'glasses';
export type VoiceLine = { text: string; lang: 'en' | 'ar' };

export type VoiceItem = {
  id: number;
  priority: VoicePriority;
  source: VoiceSource;
  lines: VoiceLine[];
  dedupeKey?: string;
  expiresAt?: number; // ms; dropped if not started by then
};

export type QueueState = { current: VoiceItem | null; waiting: VoiceItem[] };

// What the player must do after a queue operation.
export type QueueEffect =
  | { kind: 'play'; item: VoiceItem } // start this item (nothing else is playing)
  | { kind: 'interrupt'; item: VoiceItem } // stop the current speech, then start this item
  | { kind: 'stop' } // stop the current speech, nothing to play next
  | { kind: 'none' };

export type QueueResult = { state: QueueState; effect: QueueEffect; dropped: VoiceItem[] };

export const RANK: Record<VoicePriority, number> = { immediate: 4, call: 3, safety: 2, system: 1, info: 0 };
export const MAX_WAITING = 8;
export const EMPTY_QUEUE: QueueState = { current: null, waiting: [] };

function insertByPriority(waiting: VoiceItem[], item: VoiceItem, front = false): VoiceItem[] {
  const out = [...waiting];
  const rank = RANK[item.priority];
  // front: before others of the same priority (a line that was interrupted resumes first).
  const at = out.findIndex((w) => (front ? RANK[w.priority] <= rank : RANK[w.priority] < rank));
  out.splice(at === -1 ? out.length : at, 0, item);
  return out;
}

function sameKey(a: VoiceItem | null, key?: string): boolean {
  return !!a && !!key && a.dedupeKey === key;
}

export function enqueue(state: QueueState, item: VoiceItem): QueueResult {
  const { current, waiting } = state;
  if (sameKey(current, item.dedupeKey) || waiting.some((w) => sameKey(w, item.dedupeKey))) {
    return { state, effect: { kind: 'none' }, dropped: [item] };
  }
  if (!current) return { state: { current: item, waiting }, effect: { kind: 'play', item }, dropped: [] };

  if (RANK[item.priority] > RANK[current.priority]) {
    // Interrupt. Resume the interrupted line later unless it was info.
    const dropped: VoiceItem[] = [];
    let next = waiting;
    if (current.priority === 'info') dropped.push(current);
    else next = insertByPriority(next, current, true);
    return { state: { current: item, waiting: next }, effect: { kind: 'interrupt', item }, dropped };
  }
  if (item.priority === 'info') return { state, effect: { kind: 'none' }, dropped: [item] };

  let next = insertByPriority(waiting, item);
  const dropped: VoiceItem[] = [];
  while (next.length > MAX_WAITING) dropped.push(next.pop()!); // lowest priority, newest first
  return { state: { current, waiting: next }, effect: { kind: 'none' }, dropped };
}

// The current item finished (or failed): start the next one that has not expired.
export function finished(state: QueueState, now: number, id?: number): QueueResult {
  if (id !== undefined && state.current?.id !== id) return { state, effect: { kind: 'none' }, dropped: [] }; // stale callback
  const dropped: VoiceItem[] = [];
  const waiting = [...state.waiting];
  while (waiting.length > 0) {
    const next = waiting.shift()!;
    if (next.expiresAt !== undefined && now > next.expiresAt) {
      dropped.push(next);
      continue;
    }
    return { state: { current: next, waiting }, effect: { kind: 'play', item: next }, dropped };
  }
  return { state: EMPTY_QUEUE, effect: { kind: 'none' }, dropped };
}

// Remove everything from one source (e.g. Awareness stopped, call ended). Stops the current line
// if it belongs to that source and starts the next one.
export function clearSource(state: QueueState, source: VoiceSource, now: number): QueueResult {
  const dropped = state.waiting.filter((w) => w.source === source);
  const waiting = state.waiting.filter((w) => w.source !== source);
  if (state.current?.source !== source) return { state: { current: state.current, waiting }, effect: { kind: 'none' }, dropped };
  dropped.push(state.current);
  const after = finished({ current: state.current, waiting }, now);
  const effect: QueueEffect = after.effect.kind === 'play' ? { kind: 'interrupt', item: after.effect.item } : { kind: 'stop' };
  return { state: after.state, effect, dropped: [...dropped, ...after.dropped] };
}

// True while anything of this priority or higher is playing (Awareness uses it to skip ticks).
export function busyAtOrAbove(state: QueueState, priority: VoicePriority): boolean {
  return !!state.current && RANK[state.current.priority] >= RANK[priority];
}
