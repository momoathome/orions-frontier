import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALLIANCE, canAllianceAction } from '@orions-frontier/game-config';

test('alliance rights follow the rank table', () => {
  assert.equal(canAllianceAction('officer', 'manage_requests'), true);
  assert.equal(canAllianceAction('member', 'manage_requests'), false);
  assert.equal(canAllianceAction('officer', 'edit_profile'), true);
  // Kicks only reach lower ranks.
  assert.equal(canAllianceAction('officer', 'kick', 'member'), true);
  assert.equal(canAllianceAction('officer', 'kick', 'officer'), false);
  assert.equal(canAllianceAction('founder', 'kick', 'officer'), true);
  assert.equal(canAllianceAction('member', 'kick', 'member'), false);
  for (const action of ['set_role', 'transfer_founder', 'disband'] as const) {
    assert.equal(canAllianceAction('founder', action), true);
    assert.equal(canAllianceAction('officer', action), false);
  }
});

test('alliance tags are 2–5 letters, digits or . _ -', () => {
  for (const tag of ['OF', 'Ω-7', 'a.b_c']) assert.equal(ALLIANCE.TAG_PATTERN.test(tag), true, tag);
  for (const tag of ['X', 'TOOLONG', 'a b', '<b>']) {
    assert.equal(ALLIANCE.TAG_PATTERN.test(tag), false, tag);
  }
});
