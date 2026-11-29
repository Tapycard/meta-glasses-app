import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOWN_GRACE_MS, INITIAL_NOTICES, nextNotices, type NoticeInput, type NoticeState } from './glassesNotices.ts';

const up: NoticeInput = { link: 'connected', battery: 80, charging: false };
const down: NoticeInput = { link: 'connecting', battery: null, charging: false };

function run(steps: Array<[NoticeInput, number]>, start: NoticeState = INITIAL_NOTICES) {
  let s = start;
  const said: string[] = [];
  for (const [input, at] of steps) {
    const r = nextNotices(s, input, at);
    s = r.state;
    said.push(...r.notices.map((n) => n.kind));
  }
  return said;
}

test('nothing is said before the glasses were ever connected', () => {
  assert.deepEqual(run([[down, 0], [down, DOWN_GRACE_MS * 3]]), []);
});

test('a short drop is not announced', () => {
  assert.deepEqual(run([[up, 0], [down, 1000], [down, 1000 + DOWN_GRACE_MS - 1], [up, 1000 + DOWN_GRACE_MS]]), []);
});

test('a real drop is announced once, then the reconnect', () => {
  assert.deepEqual(
    run([[up, 0], [down, 1000], [down, 1000 + DOWN_GRACE_MS], [down, 60_000], [up, 70_000], [up, 80_000]]),
    ['disconnected', 'reconnected'],
  );
});

test('low battery once per discharge; again only after charging', () => {
  const at = (battery: number, charging = false): NoticeInput => ({ link: 'connected', battery, charging });
  assert.deepEqual(run([[at(30), 0], [at(20), 1], [at(18), 2], [at(15), 3]]), ['lowBattery']);
  assert.deepEqual(run([[at(19), 0], [at(19, true), 1], [at(19), 2]]), ['lowBattery', 'lowBattery']);
  const r = nextNotices(INITIAL_NOTICES, at(12), 0);
  assert.deepEqual(r.notices, [{ kind: 'lowBattery', percent: 12 }]);
});
