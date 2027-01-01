import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeError, logger, onErrorLogged, shortenIp } from '../../src/lib/logger.js';

test('logged addresses do not point at a single connection', () => {
  assert.equal(shortenIp('203.0.113.77'), '203.0.113.0');
  assert.equal(shortenIp('::ffff:203.0.113.77'), '::ffff:203.0.113.0');
  assert.equal(shortenIp('2001:db8:85a3:8d3:1319:8a2e:370:7348'), '2001:db8:85a3::');
  assert.equal(shortenIp('2001:db8::1'), '2001:db8::');
  assert.equal(shortenIp('::1'), '::');
});

test('an error is counted by its fixed text, never by what its cause says', () => {
  const cause = new Error('Failed query, params: secret words');
  assert.deepEqual(describeError([{ err: cause }, 'Trip failed']), {
    source: 'server',
    message: 'Trip failed',
  });
  assert.equal(describeError([new Error('Out of range')]).message, 'Out of range');
  assert.equal(describeError([{ err: cause }]).message, 'Unknown error');
  assert.deepEqual(describeError([{ clientError: { message: 'x is null' } }, 'Client error']), {
    source: 'browser',
    message: 'x is null',
  });
});

test('the listener hears errors of child loggers, and nothing below', () => {
  const heard: string[] = [];
  onErrorLogged(({ message }) => heard.push(message));
  const child = logger.child({ name: 'part' });
  child.warn('Only a warning');
  child.error('An error');
  logger.fatal('The end');
  onErrorLogged(null);
  logger.error('Nobody listens');
  assert.deepEqual(heard, ['An error', 'The end']);
});
