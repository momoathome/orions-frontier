import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import type { PlaytestCompletionEvent } from '../../src/lib/completion-events.js';
import { isPushService, sendPush, usePushTransport } from '../../src/lib/push.js';
import { notificationsFor } from '../../src/services/simulation/notifications.js';

afterEach(() => {
  usePushTransport(null);
});

const base = { eventId: 'e', occurredAt: new Date(), userId: 'owner', stationId: 'home' };
const kindsOf = (event: PlaytestCompletionEvent, building = false) =>
  notificationsFor(event, { name: (id) => id, isBuilding: () => building }).map((n) => [
    n.userId,
    n.kind,
  ]);

test('a building only counts once nothing else is being built', () => {
  const event = {
    ...base,
    type: 'building_completed',
    buildingKey: 'hangar',
    newLevel: 2,
    repaired: false,
  } as const;
  assert.deepEqual(kindsOf(event), [['owner', 'construction']]);
  assert.deepEqual(kindsOf(event, true), []);
});

test('storage counts for the delivery that fills it, not for those that are lost entirely', () => {
  const delivery = (credited: object, discarded: object): PlaytestCompletionEvent => ({
    ...base,
    type: 'mining_delivery_completed',
    tripId: 't',
    asteroidId: null,
    requested: {},
    credited,
    discarded,
    targetVisibilityVerified: true,
    asteroidExhausted: false,
    assignmentEnded: false,
    wreckName: null,
  });
  assert.deepEqual(kindsOf(delivery({ carbon: 5 }, { carbon: 3 })), [['owner', 'storage']]);
  assert.deepEqual(kindsOf(delivery({ carbon: 5 }, {})), []);
  assert.deepEqual(kindsOf(delivery({ carbon: 5 }, { titanium: 3 })), []);
});

test('a battle tells both sides, a fleet that turned back only its owner', () => {
  const battle = (winner: string): PlaytestCompletionEvent => ({
    ...base,
    type: 'combat_resolved',
    attackerAmount: 5,
    payback: false,
    missionId: 'm',
    defenderStationId: 'target',
    defenderUserId: 'defender',
    winner,
    attackerLosses: 0,
    defenderLosses: 0,
    integrityDamage: 0,
    defenderIntegrity: null,
    stationDestroyed: false,
    bombTarget: null,
    levelsLost: null,
    bombersShotDown: 0,
    leftoverDamage: 0,
    targetVisibilityVerified: true,
  });
  assert.deepEqual(kindsOf(battle('attacker')), [
    ['owner', 'battle'],
    ['defender', 'battle'],
  ]);
  assert.deepEqual(kindsOf(battle('allied')), [['owner', 'battle']]);
});

test('only the known push services are ever called', () => {
  for (const url of [
    'https://fcm.googleapis.com/fcm/send/x',
    'https://updates.push.services.mozilla.com/wpush/v2/x',
    'https://wns2-par02p.notify.windows.com/w/?token=x',
  ]) {
    assert.ok(isPushService(url), url);
  }
  for (const url of [
    'http://fcm.googleapis.com/x',
    'https://fcm.googleapis.com:8443/x',
    'https://localhost/x',
    'https://fcm.googleapis.com.evil.test/x',
    'https://fcm.googleapis.com@evil.test/x',
    'https://notify.windows.com.evil.test/x',
  ]) {
    assert.ok(!isPushService(url), url);
  }
});

test('a failing push service is tried again, a refusal is not', async () => {
  const target = { endpoint: 'https://fcm.googleapis.com/x', p256dh: '', auth: '' };
  const options = { ttlSeconds: 1, urgency: 'high', topic: 't' } as const;
  const attempt = async (statuses: number[]) => {
    let calls = 0;
    usePushTransport(async () => {
      const statusCode = statuses[calls++];
      if (statusCode) throw Object.assign(new Error('refused'), { statusCode });
    });
    return [await sendPush(target, '', options), calls];
  };
  assert.deepEqual(await attempt([503]), ['sent', 2]);
  assert.deepEqual(await attempt([410]), ['gone', 1]);
  assert.deepEqual(await attempt([403]), ['failed', 1]);
});
