import { createClient } from '@supabase/supabase-js';
import { canRoleUpdateClientField } from './permissions.js';
const url = import.meta.env?.VITE_SUPABASE_URL;
const key = import.meta.env?.VITE_SUPABASE_ANON_KEY;
export const configured = Boolean(url && key);
export const supabase = configured ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }) : null;
export const signIn = (email, password) => supabase.auth.signInWithPassword({ email, password });
export const signOut = () => supabase.auth.signOut();
export async function publishWebsiteToGitHub() {
  const { data, error } = await supabase.functions.invoke('publish-website');
  if (error) {
    let message = error.message;
    if (error.context instanceof Response) {
      try {
        const body = await error.context.clone().json();
        if (typeof body.error === 'string') message = body.error;
      } catch {
        // Keep the Functions client error when the response is not JSON.
      }
    }
    throw new Error(message);
  }
  if (!data?.ok) throw new Error(data?.error || 'The publishing service returned an invalid response.');
  return data;
}
export async function currentRole() {
  const { data: { user } } = await supabase.auth.getUser(); if (!user) return null;
  const { data, error } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  return error ? null : data.role;
}

export async function deleteStorageObject(bucket, path) {
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) {
    const cleanupError = new Error(`Could not remove Storage object "${path}" from "${bucket}": ${error.message}`);
    cleanupError.storageBucket = bucket;
    cleanupError.storagePath = path;
    throw cleanupError;
  }
}
export async function currentProfile() {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) return null;
  const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).single();
  if (error) throw error;
  return data;
}
export async function updateProfile(id, updates) {
  const { error } = await supabase.from('profiles').update(updates).eq('id', id);
  if (error) throw error;
}

const mappings = {
  clients: { name: 'name', contact: 'contact_person', phone: 'phone', type: 'project_type', source: 'lead_source', cDate: 'contacted_on', dDate: 'demo_on', hDate: 'handover_on', total: 'total_cost', amc: 'amc_status', renew: 'amc_renewal' },
  projects: { title: 'title', clientId: 'client_id', type: 'project_type', status: 'status', start: 'start_on', due: 'due_on', value: 'value', notes: 'notes' },
  payments: { clientId: 'client_id', projectId: 'project_id', date: 'paid_on', amount: 'amount', kind: 'kind', mode: 'mode', ref: 'reference', notes: 'notes', proof: 'proof_path' },
  quotations: { no: 'number', clientId: 'client_id', date: 'issued_on', validUntil: 'valid_until', title: 'title', total: 'total', timeline: 'timeline', domainNotes: 'domain_notes', terms: 'terms', status: 'status' },
  receipts: { no: 'number', paymentId: 'payment_id', clientId: 'client_id', date: 'issued_on', milestone: 'milestone', balance: 'balance_due', status: 'status' },
  media: { path: 'path', alt: 'alt', mime: 'mime_type', size: 'size_bytes', usage: 'usage' },
  advance_payments: { clientId: 'client_id', projectId: 'project_id', date: 'paid_on', amount: 'amount', mode: 'mode', reference: 'reference', notes: 'notes' },
  testimonials: { name: 'customer_name', designation: 'designation_company', text: 'testimonial_text', rating: 'rating', photo: 'profile_image_url', visible: 'is_published', order: 'display_order' },
};
const CREATED_AT_TABLES = new Set(['profiles', 'clients', 'projects', 'payments', 'quotations', 'receipts', 'media', 'advance_payments', 'contact_submissions', 'website_requests']);

export function createLoadQuery(client, table) {
  const query = client.from(table).select(table === 'quotations' ? '*, items:quotation_items(*)' : '*');
  if (table === 'testimonials') return query.order('display_order', { ascending: true }).order('id', { ascending: true });
  return CREATED_AT_TABLES.has(table) ? query.order('created_at', { ascending: false }) : query;
}

export async function replaceWebsiteMediaSlots(client, record) {
  if (!Array.isArray(record)) throw new Error('Website media slots must be an array.');
  const slots = record.map(row => ({ id: row.id, media_id: row.media_id, alt: row.alt }));
  const { error } = await client.rpc('replace_website_media_slots', { p_slots: slots });
  if (error) throw error;
}

export async function saveQuotation(client, record) {
  const payload = mapRecord(record, mappings.quotations);
  const items = (record.items || []).map(item => {
    const lineTotal = item.lineTotal || item.a || 0;
    return {
      description: item.description || item.d,
      deliverables: item.deliverables || item.v,
      quantity: item.quantity || 1,
      unit_price: item.unitPrice || item.a,
      amount: lineTotal,
      line_total: lineTotal,
    };
  });
  const { data, error } = await client.rpc('save_quotation_with_items', {
    p_quotation: payload,
    p_items: items,
  });
  if (error) throw error;
  return data;
}

export async function removeMediaRecord(client, id) {
  const { data, error: readError } = await client.from('media').select('path').eq('id', id).single();
  if (readError) throw readError;
  const { error } = await client.from('media').delete().eq('id', id);
  if (error) throw error;
  if (data?.path) {
    const { error: storageError } = await client.storage.from('media').remove([data.path]);
    if (storageError) {
      const cleanupError = new Error(`Media record was deleted, but Storage cleanup failed for "${data.path}": ${storageError.message}`);
      cleanupError.recordDeleted = true;
      cleanupError.storageBucket = 'media';
      cleanupError.storagePath = data.path;
      throw cleanupError;
    }
  }
}

export async function uploadAndPersistStorageObject({ bucket, path, previousPath, upload, persist, remove, queueCleanup }) {
  const queueFailedCleanup = (error) => {
    try { queueCleanup(bucket, path); }
    catch (queueError) { error.message += ` The retry request could not be saved: ${queueError.message}`; }
    error.cleanupPath = path;
  };
  const cleanupNewObject = async (error) => {
    try {
      await remove(bucket, path);
    } catch (cleanupError) {
      queueFailedCleanup(error);
      error.message += ` Uploaded object cleanup is pending for "${path}": ${cleanupError.message}`;
    }
  };
  try {
    await upload();
  } catch (error) {
    const failure = error instanceof Error ? error : new Error(String(error));
    await cleanupNewObject(failure);
    throw failure;
  }
  try {
    await persist();
  } catch (error) {
    const failure = error instanceof Error ? error : new Error(String(error));
    await cleanupNewObject(failure);
    throw failure;
  }
  if (previousPath && previousPath !== path) {
    try {
      await remove(bucket, previousPath);
    } catch (error) {
      try { queueCleanup(bucket, previousPath); }
      catch (queueError) {
        return { cleanupPending: { bucket, path: previousPath }, cleanupError: new Error(`${error.message}; retry request could not be saved: ${queueError.message}`) };
      }
      return { cleanupPending: { bucket, path: previousPath }, cleanupError: error };
    }
  }
  return { cleanupPending: null, cleanupError: null };
}

export const mapRecord = (record, mapping, reverse = false) => {
  const result = {};
  for (const [appKey, dbKey] of Object.entries(mapping)) {
    const source = reverse ? dbKey : appKey, target = reverse ? appKey : dbKey;
    if (record[source] !== undefined) result[target] = record[source] === '' ? null : record[source];
  }
  if (record.id) result.id = record.id;
  return result;
};

const normalize = (table, rows) => rows.map((row) => {
  const mapping = mappings[table];
  if (!mapping) return row;
  const result = mapRecord(row, mapping, true);
  if (table === 'quotations') result.items = row.items || [];
  return result;
});

export async function listWebsiteRequests(client = supabase) {
  const { data, error } = await client.from('website_requests').select('*').eq('request_type', 'callback').order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function listContactSubmissions(client = supabase) {
  const { data, error } = await client.from('contact_submissions').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function loadAll() {
  const tables = ['profiles', 'clients', 'projects', 'payments', 'quotations', 'receipts', 'media', 'advance_payments', 'website_content', 'website_sections', 'agency_settings', 'contact_information', 'contact_submissions', 'website_requests', 'website_media_slots', 'testimonials'];
  const result = {};
  for (const table of tables) {
    const query = createLoadQuery(supabase, table);
    const { data, error } = await query;
    if (error) throw error;
    const key = table === 'website_content' ? 'web_content' : table === 'website_sections' ? 'web_sections' : table === 'agency_settings' ? 'settings' : table === 'contact_information' ? 'contact_info' : table === 'website_media_slots' ? 'media_slots' : table;
    let normalized = normalize(table, data || []);
    if (table === 'agency_settings') normalized = normalized.map(row => ({ ...row, taxName: row.tax_name, taxRate: row.default_tax_rate, taxMode: row.default_tax_mode }));
    if (table === 'contact_information') normalized = normalized.map(row => ({ ...row, hours: row.business_hours, social: row.social_links }));
    result[key] = table === 'media' ? normalized.map(row => ({ ...row, url: row.path ? supabase.storage.from('media').getPublicUrl(row.path).data.publicUrl : '' })) : (table === 'agency_settings' || table === 'contact_information') ? normalized[0] || {} : normalized;
  }
  const content = result.web_content || [];
  const snapshot = content.find(row => row.key === '__testimonials_snapshot')?.published_value;
  result.web_draft = { values: Object.fromEntries(content.filter(row => row.draft_value !== null && row.key !== '__testimonials_snapshot').map(row => [row.key, row.draft_value])), show: Object.fromEntries((result.web_sections || []).map(row => [row.id, row.visible_draft])) };
  result.web_pub = { values: Object.fromEntries(content.filter(row => row.published_value !== null && row.key !== '__testimonials_snapshot').map(row => [row.key, row.published_value])), show: Object.fromEntries((result.web_sections || []).map(row => [row.id, row.visible_published])), publishedAt: content.find(row => row.published_at)?.published_at, testimonials: snapshot ? JSON.parse(snapshot) : [] };
  delete result.web_content;
  return result;
}

export async function saveRecord(table, record, { isUpdate = false, role } = {}) {
  if (table === 'website_draft' || table === 'website_published') {
    const { error } = await supabase.rpc('save_website_snapshot', {
      p_mode: table === 'website_draft' ? 'draft' : 'published',
      p_values: record.values || {},
      p_sections: record.show || {},
      p_published_at: table === 'website_published' ? record.publishedAt : null,
      p_testimonials: table === 'website_published' ? record.testimonials || [] : [],
    });
    if (error) throw error;
    return;
  }
  if (table === 'settings') {
    const { error } = await supabase.from('agency_settings').upsert({ id: 1, email: record.email, phone: record.phone, address: record.address, gstin: record.gstin, tax_name: record.taxName, default_tax_rate: record.taxRate, default_tax_mode: record.taxMode });
    if (error) throw error;
    return;
  }
  if (table === 'contact_info') {
    const { error } = await supabase.from('contact_information').upsert({ id: 1, email: record.email, phone: record.phone, address: record.address, business_hours: record.hours, social_links: record.social });
    if (error) throw error;
    return;
  }
  if (table === 'media_slots') {
    await replaceWebsiteMediaSlots(supabase, record);
    return;
  }
  if (table === 'migration_status') {
    const { error } = await supabase.from('migration_status').upsert({ id: 1, status: record });
    if (error) throw error;
    return;
  }
  const mapping = mappings[table];
  if (!mapping) throw new Error(`Unsupported remote collection: ${table}`);
  const payload = mapRecord(record, mapping);
  if (table === 'clients') {
    if (payload.total_cost === null) payload.total_cost = 0;
    if (isUpdate) {
      const { id, ...updates } = payload;
      const permittedUpdates = Object.fromEntries(Object.entries(updates).filter(([field]) => canRoleUpdateClientField(role, field)));
      const { error } = await supabase.rpc('update_client_fields', { p_client_id: id, p_updates: permittedUpdates });
      if (error) throw error;
    } else {
      const { error } = await supabase.from('clients').insert(payload);
      if (error) throw error;
    }
    return;
  }
  if (table === 'quotations') {
    await saveQuotation(supabase, record);
    return;
  }
  const { error } = await supabase.from(table).upsert(payload);
  if (error) throw error;
}

export async function removeRecord(table, id) {
  if (table === 'media') {
    await removeMediaRecord(supabase, id);
    return;
  }
  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) throw error;
}

export async function updateContactSubmission(id, updates) {
  const { error } = await supabase.from('contact_submissions').update(updates).eq('id', id);
  if (error) throw error;
}

export async function updateWebsiteRequest(id, status, client = supabase) {
  const { data, error } = await client.from('website_requests').update({ status }).eq('id', id).select('id').single();
  if (error) throw error;
  if (!data) throw new Error('The callback request could not be found.');
}

export async function uploadFile(bucket, path, file, options = {}) {
  const { error } = await supabase.storage.from(bucket).upload(path, file, { upsert: false, ...options });
  if (error) throw error;
  return path;
}

export async function signedUrl(bucket, path, seconds = 300) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, seconds);
  if (error) throw error;
  return data.signedUrl;
}

export async function nextDocumentNumber(kind, client = supabase) {
  const { data, error } = await client.rpc('next_document_number', { p_kind: kind });
  if (error) throw error;
  return data;
}
