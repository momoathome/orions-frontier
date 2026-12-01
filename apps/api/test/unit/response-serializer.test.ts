import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { droppedFields, strictSerializerCompiler } from '../../src/lib/response-serializer.js';

test('droppedFields names every field serialization left out, nested and in lists', () => {
  const input = {
    id: 'a',
    secret: 'x',
    at: new Date(0),
    skipped: undefined,
    list: [{ keep: 1, extra: 2 }],
  };
  const output = { id: 'a', at: '1970-01-01T00:00:00.000Z', list: [{ keep: 1 }] };
  assert.deepEqual(droppedFields(input, output), ['$.secret', '$.list[0].extra']);
});

test('the strict serializer fails on a field outside the schema and passes an exact answer', () => {
  const serialize = strictSerializerCompiler({
    schema: z.object({ id: z.string() }),
    method: 'GET',
    url: '/thing',
    httpStatus: '200',
  });
  assert.equal(serialize({ id: 'a' }), '{"id":"a"}');
  assert.throws(() => serialize({ id: 'a', passwordHash: 'x' }), /\$\.passwordHash/);
});
