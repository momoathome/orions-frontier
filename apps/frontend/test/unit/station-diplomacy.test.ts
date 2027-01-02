import type { AllianceRelation, AllianceRole, MyAlliance } from '@orions-frontier/shared';
import { expect, test } from 'vitest';
import { stationDiplomacy } from '../../src/features/alliance/station-diplomacy';

const station = (allianceTag: string | null, ownerType: 'player' | 'bot' = 'player') => ({
  isOwn: false,
  ownerType,
  ownerId: 'owner',
  allianceTag,
});

const request = (kind: 'invitation' | 'application', allianceId: string, allianceTag: string) => ({
  id: 'r1',
  kind,
  allianceId,
  allianceTag,
  allianceName: 'Alliance',
  userId: 'owner',
  username: 'Owner',
  message: '',
  createdAt: '2026-01-01T00:00:00Z',
  expiresAt: '2026-01-08T00:00:00Z',
});

const mine = (role: AllianceRole | null, requests: MyAlliance['requests'] = []): MyAlliance => ({
  alliance: role && {
    id: 'own',
    tag: 'OWN',
    name: 'Own',
    description: '',
    createdAt: '2026-01-01T00:00:00Z',
    maxMembers: 20,
    bots: false,
    members: [],
  },
  role,
  requests,
  joinBlockedUntil: null,
});

const relation = (tag: string): AllianceRelation => ({
  id: 'rel',
  allianceId: 'other',
  tag,
  name: 'Other',
  kind: 'nap',
  status: 'active',
  proposedByUs: true,
  createdAt: '2026-01-01T00:00:00Z',
  endableAt: '2026-01-01T00:00:00Z',
  warScore: null,
});

test('bots and members of the own alliance offer no diplomacy', () => {
  expect(stationDiplomacy(station(null, 'bot'), mine('founder'), [])).toBeNull();
  expect(stationDiplomacy(station('OWN'), mine('founder'), [])).toBeNull();
});

test('a bot alliance leaves only war, for those who may declare it', () => {
  const bot = station('BOT', 'bot');
  expect(stationDiplomacy(bot, mine('officer'), [])).toMatchObject({
    kind: 'propose',
    pacts: false,
  });
  expect(stationDiplomacy(station('ABC'), mine('officer'), [])).toMatchObject({ pacts: true });
  expect(stationDiplomacy(bot, mine('member'), [])).toBeNull();
  expect(stationDiplomacy(bot, mine(null), [])).toBeNull();
});

test('founders and officers invite a free player, once', () => {
  const free = station(null);
  expect(stationDiplomacy(free, mine('officer'), [])).toMatchObject({
    kind: 'invite',
    allianceId: 'own',
    request: null,
  });
  const invited = mine('founder', [request('invitation', 'own', 'OWN')]);
  expect(stationDiplomacy(free, invited, [])).toMatchObject({ request: { id: 'r1' } });
  expect(stationDiplomacy(free, mine('member'), [])).toBeNull();
  expect(stationDiplomacy(free, mine(null), [])).toBeNull();
});

test('a player without an alliance applies, once', () => {
  expect(stationDiplomacy(station('ABC'), mine(null), [])).toEqual({
    kind: 'apply',
    tag: 'ABC',
    request: null,
  });
  const applied = mine(null, [request('application', 'other', 'ABC')]);
  expect(stationDiplomacy(station('ABC'), applied, [])).toMatchObject({ request: { id: 'r1' } });
});

test('only founders and officers propose; every member sees the current relation', () => {
  const other = station('ABC');
  expect(stationDiplomacy(other, mine('officer'), [])).toMatchObject({
    kind: 'propose',
    allianceId: 'own',
  });
  expect(stationDiplomacy(other, mine('member'), [])).toBeNull();
  for (const role of ['founder', 'member'] as const) {
    expect(stationDiplomacy(other, mine(role), [relation('ABC')])).toMatchObject({
      kind: 'relation',
      relation: { kind: 'nap' },
    });
  }
});
