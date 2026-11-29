// CONVERSATION layer (P3A): memory for follow-up questions. Pure and unit-tested.
// The last few question/answer turns and the last room description go with every question, so
// "what are the items?" and "where are the keys?" work after "what's in front of me?".
// Memory fades: after MEMORY_TTL_MS without a question it starts fresh.

export type Turn = { q: string; a: string; at: number };
export type Memory = { turns: Turn[]; lastScene: string | null; sceneAt: number };

export const MAX_TURNS = 6;
export const MEMORY_TTL_MS = 5 * 60_000;
export const EMPTY_MEMORY: Memory = { turns: [], lastScene: null, sceneAt: 0 };

// The question asked automatically when Awareness starts (room level).
export const ROOM_QUESTION = {
  en: 'Where am I? Describe the place: what kind of room it is, then the main things on my left, ahead and on my right, and whether the way ahead is clear.',
  ar: 'وين أنا؟ وصف الغرفة باختصار: نوع الغرفة، وبعدين أهم الأشياء ووين مكانها.',
};

const ROOM_PATTERNS = [/where am i/i, /describe (the )?(room|place|area|surroundings)/i, /what (room|place) is this/i, /وين أنا/, /وصف (الغرفة|المكان)/];

export function isRoomQuestion(q: string): boolean {
  return ROOM_PATTERNS.some((r) => r.test(q));
}

function fresh(mem: Memory, now: number): Memory {
  const last = mem.turns[mem.turns.length - 1]?.at ?? mem.sceneAt;
  return last && now - last > MEMORY_TTL_MS ? EMPTY_MEMORY : mem;
}

export function historyFor(mem: Memory, now: number): { q: string; a: string }[] {
  return fresh(mem, now).turns.slice(-MAX_TURNS).map(({ q, a }) => ({ q, a }));
}

export function lastSceneFor(mem: Memory, now: number): string | null {
  return fresh(mem, now).lastScene;
}

export function addTurn(mem: Memory, q: string, a: string, now: number): Memory {
  const m = fresh(mem, now);
  const turns = [...m.turns, { q, a, at: now }].slice(-MAX_TURNS);
  return isRoomQuestion(q) ? { turns, lastScene: a, sceneAt: now } : { ...m, turns };
}
