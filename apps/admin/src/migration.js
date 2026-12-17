import { store } from './store.js';
import { saveRecord, uploadFile } from './supabase.js';

const COLLECTIONS = ['clients', 'projects', 'quotations', 'receipts', 'payments', 'media', 'web_draft', 'web_pub', 'settings'];
const LEGACY_KEYS = {
  clients: 'mbu_clients',
  projects: 'mbu_projects',
  quotations: 'mbu_quotations',
  receipts: 'mbu_receipts',
  payments: 'mbu_payments',
  media: 'mbu_media',
  web_draft: 'mbu_web_draft',
  web_pub: 'mbu_web_pub',
  settings: 'mbu_settings',
};

const read = (key) => {
  try {
    const value = localStorage.getItem(key);
    return value === null ? undefined : JSON.parse(value);
  } catch (error) {
    throw new Error(`Could not read ${key}: ${error.message}`);
  }
};

const validateRecord = (collection, record) => {
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('Expected an object record.');
  if (collection === 'clients' && !String(record.name || '').trim()) throw new Error('Client name is required.');
  if (collection === 'projects' && !String(record.title || '').trim()) throw new Error('Project title is required.');
  if (collection === 'payments' && !(Number(record.amount) > 0)) throw new Error('Payment amount must be greater than zero.');
  if (collection === 'quotations' && !String(record.no || '').trim()) throw new Error('Quotation number is required.');
  if (collection === 'receipts' && !String(record.no || '').trim()) throw new Error('Receipt number is required.');
};

export function exportLegacyData() {
  const data = { version: 1, exportedAt: new Date().toISOString(), collections: {} };
  for (const collection of COLLECTIONS) {
    const value = read(LEGACY_KEYS[collection]);
    if (value !== undefined) data.collections[collection] = value;
  }
  return data;
}

export function validateLegacyData(data) {
  const errors = [];
  const collections = data?.collections;
  if (!collections || typeof collections !== 'object') throw new Error('The migration file has no collections object.');
  for (const collection of COLLECTIONS) {
    const value = collections[collection];
    if (value === undefined) continue;
    if (collection === 'web_draft' || collection === 'web_pub' || collection === 'settings') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) errors.push(`${collection}: expected an object.`);
      continue;
    }
    if (!Array.isArray(value)) {
      errors.push(`${collection}: expected an array.`);
      continue;
    }
    value.forEach((record, index) => {
      try { validateRecord(collection, record); } catch (error) { errors.push(`${collection}[${index}]: ${error.message}`); }
    });
  }
  return errors;
}

export async function migrateLegacyData(data = exportLegacyData()) {
  if (store.remote && !store.can('edit', 'migration_status')) throw new Error('Your role cannot migrate remote data.');
  const errors = validateLegacyData(data);
  if (errors.length) throw new Error(`Migration validation failed:\n${errors.join('\n')}`);
  const status = { startedAt: new Date().toISOString(), migrated: {}, errors: [], complete: false };
  const existing = store.get('migration_status', {});
  if (existing?.complete && existing?.fingerprint === JSON.stringify(data.collections)) {
    return { ...existing, skipped: true };
  }
  if (store.remote) {
    const uuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || '')) ? value : crypto.randomUUID();
    const mappings = {};
    for (const collection of ['clients', 'projects', 'quotations', 'receipts', 'payments', 'media']) {
      mappings[collection] = new Map();
      for (const record of data.collections[collection] || []) mappings[collection].set(record.id, uuid(record.id));
    }
    const remap = (record, collection) => {
      const result = { ...record, id: mappings[collection].get(record.id) || uuid(record.id) };
      if (collection === 'projects') result.clientId = mappings.clients.get(record.clientId) || record.clientId;
      if (collection === 'quotations') result.clientId = mappings.clients.get(record.clientId) || record.clientId;
      if (collection === 'receipts') { result.clientId = mappings.clients.get(record.clientId) || record.clientId; result.paymentId = mappings.payments.get(record.paymentId) || record.paymentId; }
      if (collection === 'payments') { result.clientId = mappings.clients.get(record.clientId) || record.clientId; result.projectId = mappings.projects.get(record.projectId) || record.projectId; }
      return result;
    };
    const duplicate = (collection, record) => {
      const existing = store.list(collection);
      if (collection === 'clients') return existing.some(row => row.name === record.name);
      if (collection === 'projects') return existing.some(row => row.title === record.title && row.clientId === record.clientId);
      if (collection === 'quotations' || collection === 'receipts') return existing.some(row => row.no === record.no);
      if (collection === 'payments') return existing.some(row => row.clientId === record.clientId && row.date === record.date && Number(row.amount) === Number(record.amount));
      if (collection === 'media') return existing.some(row => row.name === record.name);
      return false;
    };
    for (const collection of COLLECTIONS) {
      const value = data.collections[collection];
      if (value === undefined) continue;
      try {
        if (Array.isArray(value)) {
          const records = value.map(record => mappings[collection] ? remap(record, collection) : record);
          const unique = records.filter(record => !duplicate(collection, record));
          for (const record of unique) {
            if (collection === 'media' && record.data?.startsWith('data:image/')) {
              const blob = await fetch(record.data).then(response => response.blob());
              const path = `media/${record.id}/${record.name || 'image'}`;
              await uploadFile('media', path, blob, { contentType: record.mime || blob.type });
              record.path = path;
              delete record.data;
            }
            if (collection === 'payments' && record.proof?.startsWith('data:')) {
              const allowed = /^data:(image\/(?:png|jpeg|webp|gif)|application\/pdf);base64,/i.test(record.proof);
              if (!allowed) throw new Error('Payment proof has an unsupported format.');
              const blob = await fetch(record.proof).then(response => response.blob());
              const path = `payment-proofs/${record.clientId}/${record.id}/${record.ref || 'proof'}`;
              await uploadFile('payment-proofs', path, blob, { contentType: blob.type });
              record.proof = path;
            }
            await saveRecord(collection, record);
          }
          store.setLocal(collection, [...store.list(collection), ...unique]);
          status.migrated[collection] = unique.length;
        } else {
          await saveRecord(collection === 'web_draft' ? 'website_draft' : collection === 'web_pub' ? 'website_published' : collection, value);
          store.setLocal(collection, value);
          status.migrated[collection] = 1;
        }
      } catch (error) {
        status.errors.push(`${collection}: ${error.message}`);
      }
    }
  } else for (const collection of COLLECTIONS) {
    const value = data.collections[collection];
    if (value === undefined) continue;
    try {
      if (Array.isArray(value)) {
        const existingRecords = store.list(collection);
        const ids = new Set(existingRecords.map((record) => record.id));
        const signatures = new Set(existingRecords.map((record) => JSON.stringify(record)));
        const unique = value.filter((record) => {
          const signature = JSON.stringify(record);
          if (record.id && ids.has(record.id)) return false;
          if (signatures.has(signature)) return false;
          signatures.add(signature);
          if (record.id) ids.add(record.id);
          return true;
        });
        for (const record of unique) await store.save(collection, record);
        status.migrated[collection] = unique.length;
      } else {
        await store.set(collection, value);
        status.migrated[collection] = 1;
      }
    } catch (error) {
      status.errors.push(`${collection}: ${error.message}`);
    }
  }
  status.complete = status.errors.length === 0;
  status.finishedAt = new Date().toISOString();
  status.fingerprint = JSON.stringify(data.collections);
  await store.set('migration_status', status);
  return status;
}

export async function restoreLegacySnapshot(data) {
  if (store.remote) throw new Error('Snapshot restore is available only in local mode. Use the validated migration for a non-destructive remote import.');
  const errors = validateLegacyData(data);
  if (errors.length) throw new Error(`Rollback validation failed:\n${errors.join('\n')}`);
  for (const collection of COLLECTIONS) {
    const value = data.collections[collection];
    if (value !== undefined) await store.set(collection, value);
  }
  return { restoredAt: new Date().toISOString(), collections: Object.keys(data.collections) };
}
