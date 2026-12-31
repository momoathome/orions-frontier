import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import fastifyJwt from '@fastify/jwt';
import Fastify from 'fastify';
import { WebSocket } from 'ws';
import { closeDb, initDb } from '../../src/lib/db/index.js';
import { runMigrations } from '../../src/lib/db/migrate.js';
import { attachRealtimeServer } from '../../src/lib/realtime.js';
import {
  acceptRequest,
  applyToAlliance,
  createAlliance,
  deleteAllianceRequest,
  getMyAlliance,
  invitePlayer,
  setAllianceRole,
} from '../../src/services/alliance/index.js';
import { createTestUser, deleteTestData } from '../helpers/fixtures.js';

const userIds: string[] = [];
const sockets: WebSocket[] = [];
const app = Fastify();
let url: string;

/** A player with an open game; `events` collects what the server sent them. */
async function onlinePlayer() {
  const user = await createTestUser({ createdAt: new Date(Date.now() - 48 * 3_600_000) });
  userIds.push(user.id);
  const socket = new WebSocket(url);
  sockets.push(socket);
  await once(socket, 'open');
  const events: string[] = [];
  const authenticated = once(socket, 'message');
  const token = app.jwt.sign({ userId: user.id, role: 'player' });
  socket.send(JSON.stringify({ type: 'authenticate', payload: { token }, timestamp: Date.now() }));
  await authenticated;
  socket.on('message', (data: Buffer) => {
    const message: { type: string } = JSON.parse(data.toString());
    if (message.type === 'alliance_requests_changed') events.push(message.type);
  });
  return { id: user.id, username: user.username, socket, events };
}
type Online = Awaited<ReturnType<typeof onlinePlayer>>;

/** How many events each player got since the last call; a ping round trip flushes the sockets. */
async function received(...players: Online[]) {
  return Promise.all(
    players.map(async ({ socket, events }) => {
      const pong = once(socket, 'pong');
      socket.ping();
      await pong;
      return events.splice(0).length;
    })
  );
}

before(async () => {
  await runMigrations();
  await initDb();
  await app.register(fastifyJwt, { secret: 'alliance-events-test-secret' });
  attachRealtimeServer(app, () => Promise.resolve('player'));
  url = (await app.listen({ port: 0, host: '127.0.0.1' })).replace('http://', 'ws://');
});

after(async () => {
  // The server waits for open connections before it closes.
  for (const socket of sockets) socket.terminate();
  await app.close();
  await deleteTestData({ userIds, sectorIds: [] });
  await closeDb();
});

test('invitations reach the player, applications the founder and officers, nobody else', async () => {
  const founder = await onlinePlayer();
  const officer = await onlinePlayer();
  const member = await onlinePlayer();
  const guest = await onlinePlayer();
  const tag = `E${Math.random().toString(36).slice(2, 6)}`;
  const { alliance } = await createAlliance(founder.id, { tag, name: `Alliance ${tag}` });
  const allianceId = alliance!.id;
  const requestOf = async (userId: string) =>
    (await getMyAlliance(founder.id)).requests.find((r) => r.userId === userId)!.id;
  for (const { id } of [officer, member]) {
    await applyToAlliance(id, allianceId, '');
    await acceptRequest(founder.id, await requestOf(id));
  }
  await setAllianceRole(founder.id, allianceId, officer.id, 'officer');
  const all = [founder, officer, member, guest] as const;
  await received(...all);

  await applyToAlliance(guest.id, allianceId, 'Hello');
  assert.deepEqual(await received(...all), [1, 1, 0, 1]);
  await deleteAllianceRequest(founder.id, await requestOf(guest.id));
  assert.deepEqual(await received(...all), [1, 1, 0, 1]);

  await invitePlayer(officer.id, allianceId, guest.username, '');
  assert.deepEqual(await received(...all), [1, 1, 0, 1]);
  await acceptRequest(guest.id, await requestOf(guest.id));
  assert.deepEqual(await received(...all), [1, 1, 0, 1]);
});
