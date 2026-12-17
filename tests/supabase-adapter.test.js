import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoadQuery, mapRecord, removeMediaRecord, replaceWebsiteMediaSlots, saveQuotation, uploadAndPersistStorageObject } from '../apps/admin/src/supabase.js';

test('load queries order only tables that define created_at', () => {
  const calls = [];
  const client = {
    from(table) {
      return {
        select(columns) { calls.push(['select', table, columns]); return this; },
        order(column, options) { calls.push(['order', table, column, options]); return this; },
      };
    },
  };
  for (const table of ['website_content', 'website_sections', 'agency_settings', 'contact_information', 'website_media_slots']) {
    createLoadQuery(client, table);
  }
  for (const table of ['profiles', 'clients', 'projects', 'payments', 'quotations', 'receipts', 'media', 'advance_payments', 'contact_submissions']) {
    createLoadQuery(client, table);
  }
  assert.deepEqual(calls.filter(call => call[0] === 'order').map(call => call[1]), [
    'profiles', 'clients', 'projects', 'payments', 'quotations', 'receipts', 'media', 'advance_payments', 'contact_submissions',
  ]);
});

test('website slot replacement uses one RPC and reports failure', async () => {
  const calls = [];
  const client = { rpc: async (...args) => { calls.push(args); return { error: null }; } };
  await replaceWebsiteMediaSlots(client, [{ id: 'hero', media_id: 'media-id', alt: 'Hero' }]);
  assert.deepEqual(calls, [['replace_website_media_slots', { p_slots: [{ id: 'hero', media_id: 'media-id', alt: 'Hero' }] }]]);
  await assert.rejects(replaceWebsiteMediaSlots({ rpc: async () => ({ error: new Error('RPC failed') }) }, []), /RPC failed/);
});

test('quotation replacement uses one RPC with mapped parent and item fields', async () => {
  const calls = [];
  const client = {
    rpc: async (...args) => {
      calls.push(args);
      return { data: 'quotation-id', error: null };
    },
  };
  const id = await saveQuotation(client, {
    id: 'quotation-id',
    no: 'MBU-QT-2026-001',
    clientId: 'client-id',
    date: '2026-12-16',
    total: 125,
    items: [{ description: 'Design', deliverables: 'Logo', quantity: 1, unitPrice: 125, lineTotal: 125 }],
  });
  assert.equal(id, 'quotation-id');
  assert.deepEqual(calls, [[
    'save_quotation_with_items',
    {
      p_quotation: {
        id: 'quotation-id',
        number: 'MBU-QT-2026-001',
        client_id: 'client-id',
        issued_on: '2026-12-16',
        total: 125,
      },
      p_items: [{
        description: 'Design',
        deliverables: 'Logo',
        quantity: 1,
        unit_price: 125,
        amount: 125,
        line_total: 125,
      }],
    },
  ]]);
});

test('quotation replacement sends an empty item array to clear existing items atomically', async () => {
  let call;
  await saveQuotation({
    rpc: async (...args) => { call = args; return { data: 'quotation-id', error: null }; },
  }, { id: 'quotation-id', no: 'MBU-QT-2026-001', date: '2026-12-16', total: 0, items: [] });
  assert.equal(call[0], 'save_quotation_with_items');
  assert.deepEqual(call[1].p_items, []);
});

test('quotation RPC parent failures are surfaced without follow-up requests', async () => {
  const error = new Error('quotation parent rejected');
  const calls = [];
  await assert.rejects(saveQuotation({
    rpc: async (...args) => { calls.push(args); return { data: null, error }; },
  }, { id: 'quotation-id', items: [] }), /quotation parent rejected/);
  assert.equal(calls.length, 1);
});

test('quotation RPC item failures are surfaced as one atomic request', async () => {
  const error = new Error('quotation item rejected');
  const calls = [];
  await assert.rejects(saveQuotation({
    rpc: async (...args) => { calls.push(args); return { data: null, error }; },
  }, { id: 'quotation-id', items: [{ description: 'Invalid item' }] }), /quotation item rejected/);
  assert.equal(calls.length, 1);
});

test('quotation RPC rejects unauthorized-role errors', async () => {
  const calls = [];
  await assert.rejects(saveQuotation({
    rpc: async (...args) => {
      calls.push(args);
      return { data: null, error: Object.assign(new Error('not allowed to save quotations'), { code: '42501' }) };
    },
  }, { id: 'quotation-id', items: [] }), /not allowed to save quotations/);
  assert.equal(calls.length, 1);
});

test('record mapping preserves zero values and maps empty fields to null', () => {
  assert.deepEqual(mapRecord({ total: 0, cDate: '' }, { total: 'total_cost', cDate: 'contacted_on' }), {
    total_cost: 0,
    contacted_on: null,
  });
});

test('media storage removal happens only after the database row is deleted', async () => {
  const events = [];
  const client = {
    from() {
      return {
        select() { return { eq: () => ({ single: async () => ({ data: { path: 'media/a.png' }, error: null }) }) }; },
        delete() { return { eq: async () => { events.push('database-delete'); return { error: null }; } }; },
      };
    },
    storage: { from: () => ({ remove: async paths => { events.push(['storage-remove', paths]); return { error: null }; } }) },
  };
  await removeMediaRecord(client, 'id');
  assert.deepEqual(events, ['database-delete', ['storage-remove', ['media/a.png']]]);

  events.length = 0;
  const blocked = {
    ...client,
    from() {
      return {
        select: () => ({ eq: () => ({ single: async () => ({ data: { path: 'media/a.png' }, error: null }) }) }),
        delete: () => ({ eq: async () => { events.push('database-delete'); return { error: new Error('media is in use') }; } }),
      };
    },
  };
  await assert.rejects(removeMediaRecord(blocked, 'id'), /media is in use/);
  assert.deepEqual(events, ['database-delete']);

  const cleanupFailure = {
    ...client,
    storage: { from: () => ({ remove: async () => ({ error: new Error('storage unavailable') }) }) },
  };
  await assert.rejects(removeMediaRecord(cleanupFailure, 'id'), error => {
    assert.equal(error.recordDeleted, true);
    assert.equal(error.storageBucket, 'media');
    assert.equal(error.storagePath, 'media/a.png');
    assert.match(error.message, /media\/a\.png/);
    return true;
  });
});

test('storage replacement persists the new reference before removing the old object', async () => {
  const events = [];
  const result = await uploadAndPersistStorageObject({
    bucket: 'payment-proofs',
    path: 'payment-proofs/c1/p1/new-proof.pdf',
    previousPath: 'payment-proofs/c1/p1/old-proof.pdf',
    upload: async () => events.push('upload-new'),
    persist: async () => events.push('persist-new-reference'),
    remove: async (bucket, path) => events.push(['remove', bucket, path]),
    queueCleanup: (bucket, path) => events.push(['queue', bucket, path]),
  });
  assert.deepEqual(events, [
    'upload-new',
    'persist-new-reference',
    ['remove', 'payment-proofs', 'payment-proofs/c1/p1/old-proof.pdf'],
  ]);
  assert.equal(result.cleanupPending, null);
});

test('failed reference update keeps the old object and cleans up the new upload', async () => {
  const events = [];
  await assert.rejects(uploadAndPersistStorageObject({
    bucket: 'media',
    path: 'media/id/new.webp',
    previousPath: 'media/id/old.webp',
    upload: async () => events.push('upload-new'),
    persist: async () => { events.push('persist-failed'); throw new Error('database unavailable'); },
    remove: async (bucket, path) => events.push(['remove', bucket, path]),
    queueCleanup: (bucket, path) => events.push(['queue', bucket, path]),
  }), /database unavailable/);
  assert.deepEqual(events, [
    'upload-new',
    'persist-failed',
    ['remove', 'media', 'media/id/new.webp'],
  ]);
});

test('failed old-object cleanup queues a retry without failing the saved record', async () => {
  const events = [];
  const result = await uploadAndPersistStorageObject({
    bucket: 'payment-proofs',
    path: 'payment-proofs/c1/p1/new.pdf',
    previousPath: 'payment-proofs/c1/p1/old.pdf',
    upload: async () => events.push('upload-new'),
    persist: async () => events.push('persist-new-reference'),
    remove: async (bucket, path) => {
      events.push(['remove', bucket, path]);
      if (path.endsWith('old.pdf')) throw new Error('storage unavailable');
    },
    queueCleanup: (bucket, path) => events.push(['queue', bucket, path]),
  });
  assert.deepEqual(result.cleanupPending, { bucket: 'payment-proofs', path: 'payment-proofs/c1/p1/old.pdf' });
  assert.deepEqual(events[events.length - 1], ['queue', 'payment-proofs', 'payment-proofs/c1/p1/old.pdf']);
});
