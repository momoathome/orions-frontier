import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DrizzleQueryError } from 'drizzle-orm';
import Fastify from 'fastify';
import { errorHandler } from '../../src/plugins/error-handler.js';

test('the log of a failed query names the query and its cause, but never the values', async () => {
  const lines: string[] = [];
  const app = Fastify({ logger: { stream: { write: (line: string) => void lines.push(line) } } });
  app.setErrorHandler(errorHandler);
  app.get('/', () => {
    throw new DrizzleQueryError(
      'insert into feedback values ($1)',
      ['private words'],
      new Error('connection lost')
    );
  });
  assert.equal((await app.inject('/')).statusCode, 500);
  const log = lines.join('');
  assert.match(log, /insert into feedback/);
  assert.match(log, /connection lost/);
  assert.doesNotMatch(log, /private words/);
});
