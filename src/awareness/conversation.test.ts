import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_MEMORY, MAX_TURNS, MEMORY_TTL_MS, ROOM_QUESTION, addTurn, historyFor, isRoomQuestion, lastSceneFor } from './conversation.ts';

test('follow-up questions carry the earlier turns', () => {
  let m = addTurn(EMPTY_MEMORY, "What's in front of me?", 'A wooden table with some items on it.', 0);
  m = addTurn(m, 'What are the items?', 'A laptop, a mug, keys and a phone.', 5000);
  assert.deepEqual(historyFor(m, 6000).map((t) => t.q), ["What's in front of me?", 'What are the items?']);
});

test('room questions become the scene that later questions see', () => {
  assert.ok(isRoomQuestion(ROOM_QUESTION.en));
  assert.ok(isRoomQuestion('where am I'));
  assert.ok(isRoomQuestion('وين أنا؟'));
  assert.ok(!isRoomQuestion('where are the keys?'));
  const m = addTurn(EMPTY_MEMORY, ROOM_QUESTION.en, "You're in a living room. Sofa on your left.", 0);
  assert.equal(lastSceneFor(m, 1000), "You're in a living room. Sofa on your left.");
});

test('only the last turns are kept, and memory fades after a quiet while', () => {
  let m = EMPTY_MEMORY;
  for (let i = 0; i < MAX_TURNS + 3; i++) m = addTurn(m, `q${i}`, `a${i}`, i * 1000);
  assert.equal(historyFor(m, 10_000).length, MAX_TURNS);
  assert.deepEqual(historyFor(m, 10_000 + MEMORY_TTL_MS + 1), []);
});
