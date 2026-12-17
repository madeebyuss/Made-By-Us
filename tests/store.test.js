import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../apps/admin/src/store.js';

async function withMemoryStorage(run) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => values.has(key) ? values.get(key) : null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: key => values.delete(key),
    },
  });
  try { await run(values); }
  finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
}

const fakeApi = (overrides = {}) => ({
  configured: true,
  supabase: { auth: { getSession: async () => ({ data: { session: null }, error: null }) } },
  loadAll: async () => ({}),
  saveRecord: async () => {},
  removeRecord: async () => {},
  signIn: async () => ({ error: null }),
  signOut: async () => {},
  currentProfile: async () => ({ id: 'owner-id', role: 'owner' }),
  updateProfile: async () => {},
  updateContactSubmission: async () => {},
  ...overrides,
});

test('remote save waits for Supabase before committing the cache', async () => {
  await withMemoryStorage(async () => {
    let finishWrite;
    const store = createStore(fakeApi({
      saveRecord: () => new Promise(resolve => { finishWrite = resolve; }),
    }));
    store.remote = true;
    store.profile = { role: 'owner' };
    store.setLocal('projects', [{ id: 'p1', title: 'Before' }]);

    const save = store.save('projects', { id: 'p1', title: 'After' });
    await Promise.resolve();
    assert.equal(store.list('projects')[0].title, 'Before');
    finishWrite();
    await save;
    assert.equal(store.list('projects')[0].title, 'After');
  });
});

test('remote save, set and delete failures preserve existing cache state', async () => {
  await withMemoryStorage(async () => {
    const store = createStore(fakeApi({
      saveRecord: async () => { throw new Error('remote save denied'); },
      removeRecord: async () => { throw new Error('remote delete denied'); },
      updateContactSubmission: async () => { throw new Error('remote update denied'); },
    }));
    store.remote = true;
    store.profile = { role: 'owner' };
    store.setLocal('clients', [{ id: 'c1', name: 'Existing' }]);
    store.setLocal('settings', { email: 'old@example.test' });
    store.setLocal('contact_submissions', [{ id: 's1', status: 'new' }]);

    await assert.rejects(store.save('clients', { id: 'c1', name: 'Changed' }), /remote save denied/);
    await assert.rejects(store.set('settings', { email: 'new@example.test' }), /remote save denied/);
    await assert.rejects(store.remove('clients', 'c1'), /remote delete denied/);
    await assert.rejects(store.updateContactSubmission('s1', { status: 'closed' }), /remote update denied/);
    assert.deepEqual(store.list('clients'), [{ id: 'c1', name: 'Existing' }]);
    assert.deepEqual(store.get('settings'), { email: 'old@example.test' });
    assert.deepEqual(store.list('contact_submissions'), [{ id: 's1', status: 'new' }]);
  });
});

test('local set, save and delete remain persisted', async () => {
  await withMemoryStorage(async values => {
    const store = createStore(fakeApi({ configured: false }));
    await store.set('settings', { email: 'local@example.test' });
    await store.save('clients', { id: 'c1', name: 'Local' });
    assert.equal(store.get('settings').email, 'local@example.test');
    assert.equal(JSON.parse(values.get('mbu_clients'))[0].name, 'Local');
    await store.remove('clients', 'c1');
    assert.deepEqual(store.list('clients'), []);
  });
});

test('storage cleanup retries persist locally and remain restricted to expected buckets', async () => {
  await withMemoryStorage(async () => {
    const first = createStore(fakeApi());
    first.queueStorageCleanup('media', 'media/id/orphan.webp');
    const nextSessionStore = createStore(fakeApi());
    assert.deepEqual(nextSessionStore.pendingStorageCleanup(), [{ bucket: 'media', path: 'media/id/orphan.webp' }]);
    assert.throws(() => first.queueStorageCleanup('other', 'path'), /Invalid Storage cleanup request/);
    nextSessionStore.clearStorageCleanup('media', 'media/id/orphan.webp');
    assert.deepEqual(first.pendingStorageCleanup(), []);
  });
});

test('only an Owner may update profiles and successful updates refresh cached role data', async () => {
  await withMemoryStorage(async () => {
    let updates = 0;
    const store = createStore(fakeApi({ updateProfile: async () => { updates++; } }));
    store.remote = true;
    store.profile = { id: 'owner-id', role: 'owner' };
    store.setLocal('profiles', [{ id: 'staff-id', role: 'staff' }]);
    await store.updateProfile('staff-id', { role: 'accountant' });
    assert.equal(store.list('profiles')[0].role, 'accountant');
    store.profile = { id: 'staff-id', role: 'staff' };
    await assert.rejects(store.updateProfile('staff-id', { role: 'owner' }), /Only an Owner/);
    assert.equal(updates, 1);
  });
});
