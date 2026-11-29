import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialEngineState, processFrame, sceneSimilarity, type EngineState } from './eventEngine.ts';
import { PHRASES, MAX_SPOKEN_WORDS } from './phrases.en.ts';
import type { FrameAnalysis, FrameEvent } from './types.ts';

const normal = { demoMode: false, autoDescribe: false };
const ev = (type: FrameEvent['type'], confidence = 0.9, distance: FrameEvent['distance'] = 'near', direction: FrameEvent['direction'] = 'ahead'): FrameEvent => ({ type, confidence, distance, direction });
const frame = (events: FrameEvent[], scene = ''): FrameAnalysis => ({ events, scene });

function run(frames: FrameAnalysis[], options = normal, stepMs = 2000) {
  let state: EngineState = initialEngineState();
  const said: string[][] = [];
  frames.forEach((f, i) => {
    const out = processFrame(state, f, 1_000_000 + i * stepMs, options);
    state = out.state;
    said.push(out.announcements.map((a) => a.text));
  });
  return said;
}

test('urgent between 0.7 and 0.85 needs two consecutive frames', () => {
  assert.deepEqual(run([frame([ev('obstacle_ahead', 0.75)]), frame([ev('obstacle_ahead', 0.75)])]), [[], [PHRASES.obstacle]]);
  assert.deepEqual(run([frame([ev('obstacle_ahead', 0.75)]), frame([]), frame([ev('obstacle_ahead', 0.75)])]), [[], [], []]);
});

test('urgent at 0.85 or more is spoken on the first frame', () => {
  assert.deepEqual(run([frame([ev('stairs', 0.9)])]), [[PHRASES.stairs]]);
  assert.deepEqual(run([frame([ev('obstacle_ahead', 0.85)])]), [[PHRASES.obstacle]]);
  assert.deepEqual(run([frame([ev('obstacle_ahead', 0.84)])]), [[]]);
});

test('demo mode confirms on a single frame', () => {
  assert.deepEqual(run([frame([ev('stairs')])], { demoMode: true, autoDescribe: false }), [[PHRASES.stairs]]);
});

test('low confidence and far obstacles never trigger urgent', () => {
  assert.deepEqual(run([frame([ev('obstacle_ahead', 0.65)]), frame([ev('obstacle_ahead', 0.65)])]), [[], []]);
  assert.deepEqual(run([frame([ev('obstacle_ahead', 0.9, 'far')]), frame([ev('obstacle_ahead', 0.9, 'far')])]), [[], []]);
});

test('a hazard still in view repeats every 8 s, not every frame', () => {
  const said = run(Array.from({ length: 7 }, () => frame([ev('stairs', 0.75)])), normal, 2000);
  // frames at 0,2,4,6,8,10,12 s: confirmed at 2 s, repeated at 10 s
  assert.deepEqual(said.map((s) => s.length), [0, 1, 0, 0, 0, 1, 0]);
});

test('a hazard that leaves for two frames is announced again when it returns', () => {
  const s = frame([ev('obstacle_ahead', 0.75)]);
  const said = run([s, s, frame([]), frame([]), s, s]);
  assert.deepEqual(said.map((x) => x.length), [0, 1, 0, 0, 0, 1]);
});

test('awareness is limited to once per 10 s per type and names the side', () => {
  const w = frame([ev('waving', 0.8, 'far', 'left')]);
  const said = run([w, w, w, w, w, w], normal, 2000);
  assert.deepEqual(said.map((x) => x.length), [1, 0, 0, 0, 0, 1]);
  assert.equal(said[0][0], 'Someone is waving at you, on your left.');
});

test('urgent beats awareness in the same frame', () => {
  const both = frame([ev('stairs'), ev('waving', 0.9, 'far', 'right')]);
  assert.deepEqual(run([both], { demoMode: true, autoDescribe: true }), [[PHRASES.stairs]]);
});

test('auto describe speaks only changed scenes, at most every 20 s', () => {
  const opts = { demoMode: false, autoDescribe: true };
  const said = run(
    [
      frame([], 'A hallway with a door.'),
      frame([], 'A hallway with a door at the end.'), // same scene
      frame([], 'A kitchen with a table.'), // changed but only 2 s later
      frame([], 'A kitchen with a table.'),
    ],
    opts,
    10_000,
  );
  assert.deepEqual(said, [['A hallway with a door.'], [], ['A kitchen with a table.'], []]);
});

test('auto describe off means no scene lines', () => {
  assert.deepEqual(run([frame([], 'A hallway.')]), [[]]);
});

test('scene similarity ignores small wording changes', () => {
  assert.ok(sceneSimilarity('A cardboard box in a hallway', 'a box in the hallway') >= 0.5);
  assert.ok(sceneSimilarity('A kitchen with a table', 'A hallway with a door') < 0.5);
});

test('every spoken template is 12 words or fewer', () => {
  const lines = [
    PHRASES.obstacle, PHRASES.stairs, PHRASES.awarenessOn, PHRASES.awarenessOff, PHRASES.demoOn,
    PHRASES.cameraOff, PHRASES.noConnection, PHRASES.backOnline, PHRASES.delayed, PHRASES.notSure,
    PHRASES.looking, PHRASES.stillLooking, PHRASES.noGlasses, PHRASES.noCamera, PHRASES.describeOffline, PHRASES.describeFailed, PHRASES.voiceUnavailable,
    ...(['left', 'ahead', 'right'] as const).flatMap((d) => [PHRASES.waving(d), PHRASES.approaching(d)]),
  ];
  for (const line of lines) assert.ok(line.split(/\s+/).length <= MAX_SPOKEN_WORDS, line);
});

test('Arabic: warnings and awareness lines in Arabic, 12 words or fewer; scene stays English', async () => {
  const { PHRASES_AR } = await import('./phrases.ar.ts');
  const lines = [
    PHRASES_AR.obstacle, PHRASES_AR.stairs, PHRASES_AR.waving('left'), PHRASES_AR.approaching('right'),
    PHRASES_AR.awarenessOn, PHRASES_AR.awarenessOff, PHRASES_AR.demoOn, PHRASES_AR.demoOff,
    PHRASES_AR.cameraOff, PHRASES_AR.noConnection, PHRASES_AR.backOnline, PHRASES_AR.delayed, PHRASES_AR.notSure,
    PHRASES_AR.looking, PHRASES_AR.stillLooking, PHRASES_AR.noGlasses, PHRASES_AR.noCamera, PHRASES_AR.describeOffline, PHRASES_AR.describeFailed, PHRASES_AR.voiceUnavailable,
  ];
  for (const line of lines) {
    assert.ok(line.split(/\s+/).length <= MAX_SPOKEN_WORDS, line);
    assert.doesNotMatch(line, /[A-Za-z]/, line);
  }
  const ar = { demoMode: true, autoDescribe: true, language: 'ar' as const };
  const out = processFrame(initialEngineState(), frame([ev('stairs')]), 1_000_000, ar);
  assert.deepEqual(out.announcements.map((a) => [a.text, a.lang]), [[PHRASES_AR.stairs, 'ar']]);
  const scene = processFrame(initialEngineState(), frame([], 'A long hallway.'), 1_000_000, ar);
  assert.deepEqual(scene.announcements.map((a) => [a.text, a.lang]), [['A long hallway.', 'en']]);
});

test('both languages: English first, then the same template in Arabic', async () => {
  const { PHRASES_AR } = await import('./phrases.ar.ts');
  const { PHRASES } = await import('./phrases.en.ts');
  const both = { demoMode: true, autoDescribe: false, language: 'both' as const };
  const out = processFrame(initialEngineState(), frame([ev('stairs')]), 1_000_000, both);
  assert.deepEqual(out.announcements[0].lines, [
    { lang: 'en', text: PHRASES.stairs },
    { lang: 'ar', text: PHRASES_AR.stairs },
  ]);
});

test('a near obstacle at the side is not a "Stop" warning; ahead it is', () => {
  const side = { events: [{ type: 'obstacle_ahead' as const, direction: 'left' as const, distance: 'near' as const, confidence: 0.95 }], scene: '' };
  let r = processFrame(initialEngineState(), side, 0, { demoMode: false, autoDescribe: false });
  assert.equal(r.announcements.length, 0);
  const ahead = { events: [{ ...side.events[0], direction: 'ahead' as const }], scene: '' };
  r = processFrame(r.state, ahead, 1000, { demoMode: false, autoDescribe: false });
  assert.equal(r.announcements[0]?.priority, 'urgent');
});
