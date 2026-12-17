import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLegacyData } from '../apps/admin/src/migration.js';

test('migration validates collection shapes and required records', () => {
  assert.deepEqual(validateLegacyData({ collections: { clients: [{ id: 'c1', name: 'Valid' }], payments: [{ id: 'p1', amount: 10 }] } }), []);
  assert.ok(validateLegacyData({ collections: { clients: [{ id: 'c1' }] } }).some(value => value.includes('Client name')));
  assert.ok(validateLegacyData({ collections: { payments: [{ id: 'p1', amount: 0 }] } }).some(value => value.includes('greater than zero')));
});

test('migration rejects missing collections container', () => assert.throws(() => validateLegacyData({}), /no collections object/));
