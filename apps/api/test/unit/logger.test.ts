import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shortenIp } from '../../src/lib/logger.js';

test('logged addresses do not point at a single connection', () => {
  assert.equal(shortenIp('203.0.113.77'), '203.0.113.0');
  assert.equal(shortenIp('::ffff:203.0.113.77'), '::ffff:203.0.113.0');
  assert.equal(shortenIp('2001:db8:85a3:8d3:1319:8a2e:370:7348'), '2001:db8:85a3::');
  assert.equal(shortenIp('2001:db8::1'), '2001:db8::');
  assert.equal(shortenIp('::1'), '::');
});
