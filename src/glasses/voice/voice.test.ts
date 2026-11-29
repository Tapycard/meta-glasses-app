import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchWatch, normalize, parseIntent, type VoiceWatch } from './intents.ts';
import { batteryWord, composeStatus, composeWhere, spokenName, zoneAt, type WatchFacts, type Zone } from './answers.ts';
import { startDialog, stepDialog, remember, type DialogState } from './dialog.ts';
import { MAX_WORDS, wordCount } from '../composer.ts';
import { voiceTemplatesEn } from '../templates.en.ts';
import { voiceTemplatesAr } from '../templates.ar.ts';

const sara: VoiceWatch = { id: 'w1', names: ['Sara', 'سارة', 'Sarah'] };
const omar: VoiceWatch = { id: 'w2', names: ['Omar', 'عمر'] };
const both = [sara, omar];

const NOW = Date.parse('2026-11-05T08:00:00Z');
const school: Zone = { name: 'School', lat: 25.2, lng: 55.3, radius: 300 };
const home: Zone = { name: 'Home', lat: 25.3, lng: 55.4, radius: 200 };
const facts = (overrides: Partial<WatchFacts> = {}): WatchFacts => ({
  lat: 25.2005,
  lng: 55.3005,
  locationAt: NOW - 5 * 60000,
  online: true,
  lastActiveAt: NOW - 60000,
  battery: 80,
  ...overrides,
});

// intents

test('normalize unifies Arabic letter forms and drops punctuation', () => {
  assert.equal(normalize('وين سارة؟'), 'وين ساره');
  assert.equal(normalize('أين  إلى'), 'اين الي');
  assert.equal(normalize("Where's SARA?!"), "where's sara");
});

test('English commands map to the v1 intents', () => {
  const cases: [string, string][] = [
    ["Where's Sara?", 'WHERE'],
    ['where is sarah', 'WHERE'],
    ['How is Sara doing', 'STATUS'],
    ['directions', 'DIRECTIONS'],
    ['take me to Omar', 'DIRECTIONS'],
    ['call Sara', 'CALL'],
    ['got it', 'ACK'],
    ['not now', 'NOT_NOW'],
    ['say that again', 'AGAIN'],
    ['stop', 'STOP'],
    ['cancel', 'STOP'],
    ['done', 'STOP'],
    ['yes', 'YES'],
    ['no', 'NO'],
    ['the weather tomorrow', 'UNKNOWN'],
  ];
  for (const [text, type] of cases) assert.equal(parseIntent(text, both).type, type, text);
});

test('Gulf Arabic commands map to the v1 intents and are tagged Arabic', () => {
  const cases: [string, string][] = [
    ['وين سارة؟', 'WHERE'],
    ['شلون سارة', 'STATUS'],
    ['الاتجاهات', 'DIRECTIONS'],
    ['وديني لعمر', 'DIRECTIONS'],
    ['اتصل على سارة', 'CALL'],
    ['مو الحين', 'NOT_NOW'],
    ['عيدها', 'AGAIN'],
    ['خلاص', 'STOP'],
    ['إيه', 'YES'],
    ['لا', 'NO'],
  ];
  for (const [text, type] of cases) {
    const intent = parseIntent(text, both);
    assert.equal(intent.type, type, text);
    assert.equal(intent.language, 'ar', text);
  }
  assert.equal(parseIntent('where is Sara', both).language, 'en');
});

test('names match the spoken-name list, with small mishearings and Arabic prefixes', () => {
  assert.equal(matchWatch('where is sarah', both), 'w1');
  assert.equal(matchWatch('وين ساره', both), 'w1');
  assert.equal(matchWatch('وديني لعمر', both), 'w2');
  assert.equal(matchWatch('call omer', both), 'w2'); // one letter off
  assert.equal(matchWatch('where is everyone', both), null);
  // A bare name means "where is".
  assert.deepEqual(parseIntent('Omar?', both), { type: 'WHERE', watchId: 'w2', language: 'en' });
});

test('stop words win over everything else', () => {
  assert.equal(parseIntent('stop, call Sara', both).type, 'STOP');
  assert.equal(parseIntent('خلاص اتصل', both).type, 'STOP');
  assert.equal(parseIntent("no, don't call", both).type, 'NO');
});

// answers

test('where: zone name first, then outside-zones; discreet mode never speaks an address', () => {
  assert.equal(zoneAt(25.2005, 55.3005, [home, school])?.name, 'School');
  assert.equal(
    composeWhere('Sara', facts(), [home, school], 'en', { now: NOW, discreet: true }),
    'Sara is at School, 5 minutes ago. Say "directions" or "call".',
  );
  const away = facts({ lat: 25.5, lng: 55.6, address: 'Al Wasl Road, Jumeirah 1, Dubai' });
  assert.equal(
    composeWhere('Sara', away, [school], 'en', { now: NOW, discreet: true }),
    'Sara is outside your safe zones, 5 minutes ago. Say "directions" or "call".',
  );
  assert.equal(
    composeWhere('Sara', away, [school], 'en', { now: NOW, discreet: false }),
    'Sara is near Al Wasl Road, 5 minutes ago. Say "directions" or "call".',
  );
  assert.equal(composeWhere('Sara', facts({ lat: null }), [], 'en', { now: NOW, discreet: true }), "I don't have Sara's location right now. Check the Tapy app.");
  assert.equal(
    composeWhere('سارة', facts(), [school], 'ar', { now: NOW, discreet: true }),
    'سارة في School، قبل 5 دقايق. قول «الاتجاهات» أو «اتصل».',
  );
});

test('status speaks battery as a word, never a number', () => {
  assert.equal(batteryWord(80), 'good');
  assert.equal(batteryWord(20), 'low');
  assert.equal(batteryWord(9), 'very_low');
  const line = composeStatus('Sara', facts({ battery: 12 }), 'en', NOW);
  assert.equal(line, `Sara's watch is online, battery very low. Say "where" or "call".`);
  assert.doesNotMatch(line, /\d/);
  assert.doesNotMatch(composeStatus('سارة', facts({ battery: 55 }), 'ar', NOW), /\d/);
  assert.equal(
    composeStatus('Sara', facts({ online: false, lastActiveAt: NOW - 3 * 3600000 }), 'en', NOW),
    `Sara's watch is offline, last seen 3 hours ago. Say "where" or "call".`,
  );
});

test('spoken name follows the language', () => {
  assert.equal(spokenName(sara, 'en'), 'Sara');
  assert.equal(spokenName(sara, 'ar'), 'سارة');
  assert.equal(spokenName({ id: 'x', names: ['Lina'] }, 'ar'), 'Lina');
});

test('every voice line is at most 20 words and ends with a sentence mark', () => {
  const name = 'Sara Abdullah';
  for (const t of [voiceTemplatesEn, voiceTemplatesAr]) {
    const lines = [
      t.whereZone(name, 'Grandma House', t.ago(45)),
      t.whereAddress(name, 'Al Wasl Road Jumeirah One Dubai', t.ago(130)),
      t.whereOutside(name, t.ago(1)),
      t.noLocation(name),
      t.statusOnline(name, t.battery.very_low),
      t.statusOffline(name, t.ago(600)),
      t.confirmCall(name),
      t.calling(name),
      t.callCancelled(),
      t.noNumber(name),
      t.directions(name),
      t.whichWatch(name, 'Omar'),
      t.reprompt1(name),
      t.reprompt2(name),
      t.handoff(),
      t.silence1(name),
      t.silence2(),
      t.stopped(),
      t.ack(),
      t.notNow(name),
      t.nothingToRepeat(),
    ];
    for (const line of lines) {
      assert.ok(wordCount(line) <= MAX_WORDS, `${wordCount(line)} words: ${line}`);
      assert.match(line, /[.?؟»]"?$/, line);
    }
  }
});

// dialog

function talk(inputs: (string | null)[], watches = both, start: DialogState = startDialog('en')) {
  let state = start;
  return inputs.map((input) => {
    const step = stepDialog(state, input === null ? { kind: 'silence' } : { kind: 'heard', text: input }, watches);
    state = step.say ? step.state : remember(step.state, 'composed line');
    return step;
  });
}

test('where, then a follow-up "call" about the same watch needs an explicit yes', () => {
  const [where, call, yes] = talk(["where's Sara", 'call', 'yes']);
  assert.deepEqual(where.action, { type: 'answerWhere', watchId: 'w1' });
  assert.equal(where.listen, true);
  assert.equal(call.say, `Call Sara's watch? Say yes or no.`);
  assert.equal(call.action, null);
  assert.deepEqual(yes.action, { type: 'placeCall', watchId: 'w1' });
  assert.equal(yes.listen, false);
});

test('no call without yes: "no", silence and stop all cancel', () => {
  const [, no] = talk(['call Sara', 'no']);
  assert.equal(no.say, 'Okay, not calling. Say "where" or "stop".');
  assert.equal(no.action, null);
  const [, s1, s2] = talk(['call Sara', null, null]);
  assert.equal(s1.say, `Call Sara's watch? Say yes or no.`);
  assert.equal(s2.state.phase, 'ended');
  assert.ok([s1, s2].every((s) => s.action === null));
  const [, stop] = talk(['call Sara', 'stop']);
  assert.equal(stop.say, 'Okay, stopping.');
  assert.equal(stop.action, null);
});

test('directions need no confirmation', () => {
  const [step] = talk(['directions to Omar']);
  assert.deepEqual(step.action, { type: 'openDirections', watchId: 'w2' });
  assert.equal(step.say, `Opening directions to Omar. Follow the map's voice guidance.`);
});

test('repair: two reprompts, then hand off to the phone', () => {
  const [a, b, c] = talk(['blah', 'what about the weather', 'pizza']);
  assert.equal(a.say, `Sorry, I didn't get that. Say "where is Sara" or "call".`);
  assert.equal(b.say, `Try "where is Sara", "directions", or "call".`);
  assert.deepEqual(c.action, { type: 'handoff' });
  assert.equal(c.state.phase, 'ended');
});

test('silence: rephrase, restate, stop', () => {
  const [a, b, c] = talk([null, null, null]);
  assert.equal(a.say, `I'm listening. Ask "where is Sara?"`);
  assert.equal(b.say, 'Say a name, or say "stop".');
  assert.equal(c.say, 'Okay, stopping.');
  assert.equal(c.listen, false);
});

test('two watches and no name: ask which, then a bare name answers it', () => {
  const [which, name] = talk(['where are they', 'Omar']);
  assert.equal(which.say, 'Which watch? Say a name, like Sara or Omar.');
  assert.deepEqual(name.action, { type: 'answerWhere', watchId: 'w2' });
  const [direct] = talk(['status'], [sara]);
  assert.deepEqual(direct.action, { type: 'answerStatus', watchId: 'w1' }); // one watch: no question
});

test('replies follow the language of the last utterance; repeating "call" is not a yes', () => {
  const [ar, en] = talk(['اتصل بسارة', 'call Sara']);
  assert.equal(ar.say, 'أتصل بساعة سارة؟ قول إيه أو لا.');
  assert.equal(en.say, `Call Sara's watch? Say yes or no.`);
  assert.equal(en.action, null);
  const [, , yes] = talk(['اتصل بسارة', 'call Sara', 'إيه']);
  assert.deepEqual(yes.action, { type: 'placeCall', watchId: 'w1' });
});

test('again repeats the last spoken line; not now snoozes the watch in focus', () => {
  const [, again] = talk(['call Sara', 'again']);
  assert.equal(again.say, `Call Sara's watch? Say yes or no.`);
  const steps = talk(['not now'], both, startDialog('en', 'w1'));
  assert.deepEqual(steps[0].action, { type: 'snooze', watchId: 'w1' });
  const [ack] = talk(['got it'], both, startDialog('en', 'w1'));
  assert.deepEqual(ack.action, { type: 'ack', watchId: 'w1' });
});
