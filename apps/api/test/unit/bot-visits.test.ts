import assert from 'node:assert/strict';
import test from 'node:test';
import type { BotStrength } from '../../src/services/bot/profiles.js';
import { strengthForUser } from '../../src/services/bot/profiles.js';
import { nextDecisionAt, VISIT_MS } from '../../src/services/bot/visits.js';

const MINUTE = 60_000;
const joined = new Date('2026-01-01T00:00:00.000Z');

const botOf = (strength: BotStrength): string => {
  for (let n = 0; ; n++) if (strengthForUser(`bot-${n}`) === strength) return `bot-${n}`;
};

/** Every decision of a bot's first two days. */
function decisions(userId: string): number[] {
  const times = [joined.getTime()];
  const end = joined.getTime() + 48 * 60 * MINUTE;
  for (let now = joined.getTime(); now < end; times.push(now)) {
    now = nextDecisionAt(userId, joined, new Date(now)).getTime();
  }
  return times;
}

test('a bot looks in as often as its strength allows and plays about a quarter of an hour', () => {
  for (const [strength, visits] of [
    ['weak', 12],
    ['even', 24],
    ['strong', 96],
  ] as const) {
    const times = decisions(botOf(strength));
    const gaps = times.slice(1).map((time, i) => time - (times[i] ?? 0));
    const breaks = gaps.filter((gap) => gap > 75_000);
    assert.ok(Math.abs(breaks.length - visits) <= 1, `${strength}: ${breaks.length} breaks`);

    // Within a visit it decides every minute or so, and no visit outlasts its time.
    let start = times[0] ?? 0;
    times.slice(1).forEach((time, i) => {
      if ((gaps[i] ?? 0) > 75_000) start = time;
      assert.ok(time - start < VISIT_MS);
      assert.ok((gaps[i] ?? 0) >= MINUTE);
    });
    assert.ok(new Set(breaks).size > 1, 'visits must not come like clockwork');
  }
});

test('a decision delayed past the visit leads to the next one', () => {
  const userId = botOf('weak');
  const next = nextDecisionAt(userId, joined, new Date(joined.getTime() + 60 * MINUTE)).getTime();
  assert.ok(next >= joined.getTime() + 240 * MINUTE && next < joined.getTime() + 300 * MINUTE);
});
