import assert from 'node:assert/strict';
import test from 'node:test';
import type { BotStrength } from '@orions-frontier/shared';
import { nextDecisionAt, VISIT_MS } from '../../src/services/bot/visits.js';

const MINUTE = 60_000;
const joined = new Date('2026-01-01T00:00:00.000Z');

const botOf = (strength: BotStrength) => ({ userId: 'bot-1', strength, joinedAt: joined });

/** Every decision of a bot's first two days. */
function decisions(bot: ReturnType<typeof botOf>): number[] {
  const times = [joined.getTime()];
  const end = joined.getTime() + 48 * 60 * MINUTE;
  for (let now = joined.getTime(); now < end; times.push(now)) {
    now = nextDecisionAt(bot, new Date(now)).getTime();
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
  const next = nextDecisionAt(botOf('weak'), new Date(joined.getTime() + 60 * MINUTE)).getTime();
  assert.ok(next >= joined.getTime() + 240 * MINUTE && next < joined.getTime() + 300 * MINUTE);
});
