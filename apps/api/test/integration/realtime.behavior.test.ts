import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { after, before, test } from 'node:test';
import Fastify from 'fastify';
import fastifyJwt from '@fastify/jwt';
import { WebSocket } from 'ws';
import {
  attachRealtimeServer,
  closeUserSockets,
  publishToEveryone,
  publishUserEvent,
} from '../../src/lib/realtime.js';

const secret = 'realtime-behavior-test-secret';
const userId = crypto.randomUUID();
const bannedUserId = crypto.randomUUID();
const bannedLater = new Set<string>();
const dbDown = new Set<string>();
/** Lookups of these accounts wait for the promise. */
const slow = new Map<string, Promise<unknown>>();
const app = Fastify();
let url: string;

before(async () => {
  await app.register(fastifyJwt, { secret });
  attachRealtimeServer(app, async ({ userId: id }) => {
    await slow.get(id);
    return dbDown.has(id)
      ? Promise.reject(new Error('connection refused'))
      : Promise.resolve(id === bannedUserId || bannedLater.has(id) ? null : 'player');
  });
  const address = await app.listen({ port: 0, host: '127.0.0.1' });
  url = address.replace('http://', 'ws://');
});

after(async () => {
  await app.close();
});

test('authenticates clients and sends user events from the API process', async () => {
  const client = new WebSocket(url);
  await once(client, 'open');
  const authenticated = once(client, 'message');
  client.send(
    JSON.stringify({
      type: 'authenticate',
      payload: { token: app.jwt.sign({ userId, role: 'player' }) },
      timestamp: Date.now(),
    })
  );
  const [authMessage] = await authenticated;
  assert.equal(JSON.parse(authMessage.toString()).type, 'authenticated');

  const event = once(client, 'message');
  publishUserEvent(userId, 'transport_tick_completed', { settled: 1 });
  const [eventMessage] = await event;
  assert.deepEqual(JSON.parse(eventMessage.toString()).payload, { settled: 1 });
  const broadcast = once(client, 'message');
  publishToEveryone('announcements_changed', {});
  const [everyone] = await broadcast;
  assert.equal(JSON.parse(everyone.toString()).type, 'announcements_changed');
  client.close();
  await once(client, 'close');

  const invalidClient = new WebSocket(url);
  await once(invalidClient, 'open');
  const rejected = once(invalidClient, 'close');
  invalidClient.send(
    JSON.stringify({
      type: 'authenticate',
      payload: { token: 'invalid' },
      timestamp: Date.now(),
    })
  );
  const [code] = await rejected;
  assert.equal(code, 4401);

  // A still valid token of a banned account is turned away as well.
  const bannedClient = new WebSocket(url);
  await once(bannedClient, 'open');
  const bannedRejected = once(bannedClient, 'close');
  bannedClient.send(
    JSON.stringify({
      type: 'authenticate',
      payload: { token: app.jwt.sign({ userId: bannedUserId, role: 'player' }) },
      timestamp: Date.now(),
    })
  );
  const [bannedCode] = await bannedRejected;
  assert.equal(bannedCode, 4401);
});

test('a ping closes the socket once the account was banned after login', async () => {
  const lateUserId = crypto.randomUUID();
  const client = new WebSocket(url);
  await once(client, 'open');
  const authenticated = once(client, 'message');
  client.send(
    JSON.stringify({
      type: 'authenticate',
      payload: { token: app.jwt.sign({ userId: lateUserId, role: 'player' }) },
    })
  );
  await authenticated;
  const pong = once(client, 'message');
  client.send(JSON.stringify({ type: 'ping' }));
  const [pongMessage] = await pong;
  assert.equal(JSON.parse(pongMessage.toString()).type, 'pong');

  bannedLater.add(lateUserId);
  const closed = once(client, 'close');
  client.send(JSON.stringify({ type: 'ping' }));
  const [code] = await closed;
  assert.equal(code, 4401);
});

test('closing the sockets of a user reaches one that is just logging in', async () => {
  const id = crypto.randomUUID();
  const lookup = new EventEmitter();
  slow.set(id, once(lookup, 'done'));
  const client = new WebSocket(url);
  await once(client, 'open');
  const closed = once(client, 'close');
  client.send(
    JSON.stringify({
      type: 'authenticate',
      payload: { token: app.jwt.sign({ userId: id, role: 'player' }) },
    })
  );
  // The lookup has read the open account, and the lock comes before its answer.
  await new Promise((resolve) => setTimeout(resolve, 100));
  closeUserSockets(id);
  lookup.emit('done');
  assert.equal((await closed)[0], 4401);
});

test('a failed account lookup closes with 1013 so the client keeps its token', async () => {
  const downUserId = crypto.randomUUID();
  dbDown.add(downUserId);
  const token = app.jwt.sign({ userId: downUserId, role: 'player' });
  const client = new WebSocket(url);
  await once(client, 'open');
  const closed = once(client, 'close');
  client.send(JSON.stringify({ type: 'authenticate', payload: { token } }));
  const [code] = await closed;
  assert.equal(code, 1013);

  dbDown.delete(downUserId);
  const pinged = new WebSocket(url);
  await once(pinged, 'open');
  const authenticated = once(pinged, 'message');
  pinged.send(JSON.stringify({ type: 'authenticate', payload: { token } }));
  await authenticated;
  dbDown.add(downUserId);
  const pingClosed = once(pinged, 'close');
  pinged.send(JSON.stringify({ type: 'ping' }));
  const [pingCode] = await pingClosed;
  assert.equal(pingCode, 1013);
});

test('an oversized message closes only its own socket, not the process', async () => {
  const client = new WebSocket(url);
  await once(client, 'open');
  const closed = once(client, 'close');
  client.send('x'.repeat(5_000));
  const [code] = await closed;
  assert.equal(code, 1009);

  const next = new WebSocket(url);
  await once(next, 'open');
  next.close();
  await once(next, 'close');
});

test('one account cannot hold more than ten sockets', async () => {
  const token = app.jwt.sign({ userId: crypto.randomUUID(), role: 'player' });
  const connect = async () => {
    const client = new WebSocket(url);
    await once(client, 'open');
    client.send(JSON.stringify({ type: 'authenticate', payload: { token } }));
    return client;
  };
  const open: WebSocket[] = [];
  for (let index = 0; index < 10; index += 1) {
    const client = await connect();
    await once(client, 'message');
    open.push(client);
  }

  const [code] = await once(await connect(), 'close');
  assert.equal(code, 1013);

  // A closed tab frees its place.
  const first = open.shift();
  assert.ok(first);
  first.close();
  await once(first, 'close');
  const next = await connect();
  const [message] = await once(next, 'message');
  assert.equal(JSON.parse(message.toString()).type, 'authenticated');
  for (const client of [...open, next]) client.close();
});
