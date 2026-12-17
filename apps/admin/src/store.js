// Single data-access point. Local mode remains the offline-compatible fallback.
import { uid } from '../../../shared/calc.js';
import { configured, supabase, loadAll, saveRecord, removeRecord, signIn, signOut, currentProfile, updateProfile, updateContactSubmission } from './supabase.js';
import { canRolePerform } from './permissions.js';
const P = 'mbu_';
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(P + k)); return v ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } };
const collectionName = (name) => name === 'web_draft' ? 'website_draft' : name === 'web_pub' ? 'website_published' : name;

const defaultApi = { configured, supabase, loadAll, saveRecord, removeRecord, signIn, signOut, currentProfile, updateProfile, updateContactSubmission };

export function createStore(api = defaultApi) {
  const cache = new Map();
  const cleanupKey = 'storage_cleanup';
  const commit = (name, value, remote) => {
    if (!remote && !write(name, value)) throw new Error('Could not save: browser storage is full or unavailable.');
    cache.set(collectionName(name), value);
  };
  const store = {
    configured: api.configured,
    productionAuthRequired: Boolean(import.meta.env?.PROD && !api.configured),
    profile: null,
    ready: false,
    remote: false,
    initError: null,
    async init() {
      this.profile = null;
      this.remote = false;
      this.ready = false;
      this.initError = null;
      cache.clear();
      if (!api.configured) { this.ready = true; return false; }
      try {
        const { data: { session }, error: sessionError } = await api.supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!session) { this.ready = true; return false; }
        const profile = await api.currentProfile();
        if (!profile) throw new Error('Your account has no profile. Ask an owner to assign your role.');
        const data = await api.loadAll();
        Object.entries(data).forEach(([key, value]) => cache.set(key, value));
        this.profile = profile;
        this.remote = true;
        this.ready = true;
        return true;
      } catch (error) {
        this.initError = error;
        throw error;
      }
    },
    async signIn(email, password) {
      const result = await api.signIn(email, password);
      if (result.error) throw result.error;
      await this.init();
      return this.profile;
    },
    async signOut() {
      if (api.configured) await api.signOut();
      cache.clear();
      this.profile = null;
      this.remote = false;
    },
    can(action, collection) {
      if (this.productionAuthRequired) return false;
      if (!api.configured) return true;
      return canRolePerform(this.profile?.role, action, collection);
    },
    async updateProfile(id, updates) {
      if (this.profile?.role !== 'owner') throw new Error('Only an Owner can manage user roles.');
      await api.updateProfile(id, updates);
      if (updates.role) {
        const profiles = this.list('profiles').map(profile => profile.id === id ? { ...profile, role: updates.role } : profile);
        commit('profiles', profiles, this.remote);
        if (this.profile.id === id) this.profile = { ...this.profile, role: updates.role };
      }
    },
    async updateContactSubmission(id, updates) {
      if (!this.can('edit', 'contact_submissions')) throw new Error('Not allowed.');
      await api.updateContactSubmission(id, updates);
      const submissions = this.list('contact_submissions').map(item => item.id === id ? { ...item, ...updates } : item);
      commit('contact_submissions', submissions, this.remote);
    },
    list: (n) => cache.has(collectionName(n)) ? cache.get(collectionName(n)) : read(n, []),
    get: (n, d) => cache.has(collectionName(n)) ? cache.get(collectionName(n)) : read(n, d),
    setLocal(n, v) {
      commit(n, v, this.remote);
      return true;
    },
    async persist(n, v) {
      return this.set(n, v);
    },
    async set(n, v) {
      const key = collectionName(n);
      if (this.remote && !this.can('edit', key) && !this.can('create', key)) throw new Error('Not allowed.');
      if (this.remote) await api.saveRecord(key, v);
      commit(n, v, this.remote);
      return true;
    },
    async save(n, r) {
      const key = collectionName(n), current = cache.has(key) ? cache.get(key) : read(n, []);
      const existingRecord = r.id ? current.find((x) => x.id === r.id) : null;
      const existing = Boolean(existingRecord);
      if (this.remote && !this.can(existing ? 'edit' : 'create', key)) throw new Error('Not allowed.');
      const record = existing ? { ...existingRecord, ...r } : r.id ? { ...r } : { ...r, id: uid(), createdAt: new Date().toISOString() };
      if (this.remote) await api.saveRecord(key, record, { isUpdate: existing, role: this.profile?.role });
      const next = current.slice();
      const index = next.findIndex((item) => item.id === record.id);
      if (index >= 0) next[index] = record;
      else next.unshift(record);
      commit(n, next, this.remote);
      return next;
    },
    async saveConfirmed(n, r) {
      return this.save(n, r);
    },
    async remove(n, id) {
      const key = collectionName(n);
      if (this.remote && !this.can('delete', key)) throw new Error('Not allowed.');
      const current = cache.has(key) ? cache.get(key) : read(n, []);
      if (this.remote) await api.removeRecord(key, id);
      commit(n, current.filter((x) => x.id !== id), this.remote);
      return true;
    },
    pendingStorageCleanup() {
      return read(cleanupKey, []);
    },
    queueStorageCleanup(bucket, path) {
      if (!['media', 'payment-proofs'].includes(bucket) || typeof path !== 'string' || !path) throw new Error('Invalid Storage cleanup request.');
      const pending = this.pendingStorageCleanup();
      if (!pending.some(item => item.bucket === bucket && item.path === path)) pending.push({ bucket, path });
      if (!write(cleanupKey, pending)) throw new Error(`Could not save the retry request for Storage object "${path}".`);
    },
    clearStorageCleanup(bucket, path) {
      const pending = this.pendingStorageCleanup().filter(item => item.bucket !== bucket || item.path !== path);
      if (!write(cleanupKey, pending)) throw new Error(`Could not clear the retry request for Storage object "${path}".`);
    },
  };
  return store;
}

export const store = createStore();
