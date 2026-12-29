import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spreadOf } from '../../src/services/admin/spread.js';

test('median and quartiles are interpolated, and nothing has none', () => {
  assert.equal(spreadOf([]), null);
  assert.deepEqual(spreadOf([7]), { low: 7, median: 7, high: 7 });
  assert.deepEqual(spreadOf([4, 0]), { low: 1, median: 2, high: 3 });
  assert.deepEqual(spreadOf([40, 10, 30, 20]), { low: 17.5, median: 25, high: 32.5 });
  assert.deepEqual(spreadOf([5, 100, 3, 1, 4]), { low: 3, median: 4, high: 5 });
});
