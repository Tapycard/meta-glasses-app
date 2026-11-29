import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addressedToTapy } from './addressed.ts';

const ask = (s: string, last: string | null = null) => addressedToTapy(s, last);

test('questions about the surroundings are answered without a wake word', () => {
  for (const q of [
    "what's in front of me",
    'what are the items',
    'where are the keys',
    'describe the room',
    'is the path clear',
    'is anyone here',
    'where is the door',
    'read the sign',
    'what colour is this',
    'وين أنا',
    'شو قدامي',
    'وين الباب',
  ]) {
    const r = ask(q);
    assert.ok(r.ask, q);
  }
});

test('the name works as a wake word and is removed', () => {
  assert.deepEqual(ask('Hey Tapy, what am I looking at?'), { ask: true, question: 'what am I looking at?' });
  assert.deepEqual(ask('tappy where is the chair'), { ask: true, question: 'where is the chair' });
  assert.deepEqual(ask('Tapy'), { ask: true, question: "What's in front of me?" });
  assert.deepEqual(ask('تابي وش قدامي'), { ask: true, question: 'وش قدامي' });
});

test('chatter nearby is ignored', () => {
  for (const s of ['yes', 'I will call you later', 'the meeting starts at eight', 'okay thanks']) {
    assert.deepEqual(ask(s), { ask: false, why: 'chatter' }, s);
  }
});

test("Tapy's own voice (echo) is ignored", () => {
  const said = 'In front of you is a wooden table with some items on it.';
  assert.deepEqual(ask('a wooden table with some items on it', said), { ask: false, why: 'echo' });
  assert.ok(ask('what are the items on it', said).ask); // a real follow-up still passes
});
