import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextVoice, pickVoice, voiceLabel, voicesFor, type TtsVoice } from './voicePick.ts';

const v = (identifier: string, language: string, quality = 'Default'): TtsVoice => ({ identifier, name: identifier, quality, language });

const VOICES: TtsVoice[] = [
  v('cmn-cn-x-ccc-local', 'zh-CN'),
  v('en-in-x-ene-local', 'en-IN'),
  v('en-us-x-iol-network', 'en-US', 'Enhanced'),
  v('en-us-x-tpf-local', 'en-US'),
  v('en-gb-x-gba-local', 'en-GB'),
  v('ar-xa-x-arz-local', 'ar'),
  v('ar-ae-x-local', 'ar-AE'),
];

test('picks an on-device US English voice, never a Chinese or Indian-English one first', () => {
  assert.equal(pickVoice(VOICES, 'en', null), 'en-us-x-tpf-local');
  assert.ok(!voicesFor(VOICES, 'en').some((x) => x.language === 'zh-CN'));
});

test('Arabic prefers the UAE voice', () => {
  assert.equal(pickVoice(VOICES, 'ar', null), 'ar-ae-x-local');
});

test('a saved voice wins while it is installed', () => {
  assert.equal(pickVoice(VOICES, 'en', 'en-gb-x-gba-local'), 'en-gb-x-gba-local');
  assert.equal(pickVoice(VOICES, 'en', 'removed-voice'), 'en-us-x-tpf-local');
});

test('no voice for the language: phone default (null)', () => {
  assert.equal(pickVoice([v('cmn-cn', 'zh-CN')], 'en', null), null);
});

test('underscored locales (en_US) are understood', () => {
  assert.equal(pickVoice([v('a', 'en_IN'), v('b', 'en_US')], 'en', null), 'b');
});

test('change voice cycles through the list', () => {
  const list = voicesFor(VOICES, 'en').map((x) => x.identifier);
  assert.equal(nextVoice(VOICES, 'en', list[0]), list[1]);
  assert.equal(nextVoice(VOICES, 'en', list[list.length - 1]), list[0]);
  assert.equal(voiceLabel(VOICES, 'en', list[0]), `en-US · 1/${list.length}`);
});
