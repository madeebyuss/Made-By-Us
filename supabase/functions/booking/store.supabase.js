// Supabase (Postgres) store for the booking function. UNTESTED against a real project: review with backend/proposed-sql/0002_bookings.sql.
// Uses the service-role key that Supabase injects into Edge Functions. It never reaches the browser.
const map = (r) => r && ({ id: r.id, ref: r.ref, manageTokenHash: r.manage_token_hash, name: r.name, email: r.email, company: r.company, notes: r.notes, startAt: r.start_at, endAt: r.end_at, status: r.status, googleEventId: r.google_event_id, meetUrl: r.meet_url, timezone: r.timezone, createdAt: r.created_at });
const col = { manageTokenHash: 'manage_token_hash', startAt: 'start_at', endAt: 'end_at', googleEventId: 'google_event_id', meetUrl: 'meet_url' };
const toRow = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [col[k] || k, v]));
const fail = (e) => { if (e.code === '23505') throw Object.assign(new Error('slot_taken'), { code: 'SLOT_TAKEN' }); throw e; };
const throwIfError = ({ error }) => { if (error) throw error; };
export function createSupabaseStore(db) {
  return {
    async getConfig() {
      const [s, h, x] = await Promise.all([db.from('booking_settings').select('*').eq('id', 1).maybeSingle(), db.from('booking_hours').select('*').order('weekday'), db.from('booking_exceptions').select('*').order('date')]);
      throwIfError(s); throwIfError(h); throwIfError(x);
      const r = s.data; return { settings: r && { timezone: r.timezone, slotMinutes: r.slot_minutes, bufferMinutes: r.buffer_minutes, minNoticeHours: r.min_notice_hours, maxDaysAhead: r.max_days_ahead }, hours: (h.data || []).map((x) => ({ weekday: x.weekday, enabled: x.enabled, start: x.start_time.slice(0, 5), end: x.end_time.slice(0, 5) })), exceptions: (x.data || []).map((e) => ({ id: e.id, date: e.date, start: e.start_time?.slice(0, 5) || null, end: e.end_time?.slice(0, 5) || null, reason: e.reason })) };
    },
    async saveConfig({ settings: s, hours, exceptions }) {
      throwIfError(await db.from('booking_settings').upsert({ id: 1, timezone: s.timezone, slot_minutes: s.slotMinutes, buffer_minutes: s.bufferMinutes, min_notice_hours: s.minNoticeHours, max_days_ahead: s.maxDaysAhead }));
      throwIfError(await db.from('booking_hours').upsert(hours.map((h) => ({ weekday: h.weekday, enabled: h.enabled, start_time: h.start, end_time: h.end }))));
      throwIfError(await db.from('booking_exceptions').delete().neq('id', '00000000-0000-0000-0000-000000000000'));
      if (exceptions.length) throwIfError(await db.from('booking_exceptions').insert(exceptions.map((e) => ({ date: e.date, start_time: e.start || null, end_time: e.end || null, reason: e.reason || null }))));
    },
    async listBookings({ from, to, statuses } = {}) { let q = db.from('bookings').select('*').order('start_at'); if (from) q = q.gte('end_at', from); if (to) q = q.lte('start_at', to); if (statuses) q = q.in('status', statuses); const { data, error } = await q; if (error) throw error; return data.map(map); },
    async findBookingByRef(ref) { const { data, error } = await db.from('bookings').select('*').eq('ref', ref).maybeSingle(); if (error) throw error; return map(data); },
    async findBookingById(id) { const { data, error } = await db.from('bookings').select('*').eq('id', id).maybeSingle(); if (error) throw error; return map(data); },
    async insertBooking(b) { const { data, error } = await db.from('bookings').insert(toRow(b)).select().single(); if (error) fail(error); return map(data); },
    async updateBooking(id, patch) { const { data, error } = await db.from('bookings').update(toRow(patch)).eq('id', id).select().single(); if (error) fail(error); return map(data); },
    async deleteBooking(id) { throwIfError(await db.from('bookings').delete().eq('id', id)); },
    async countActiveByEmail(email, nowIso) { const { count, error } = await db.from('bookings').select('id', { count: 'exact', head: true }).eq('email', email).in('status', ['pending', 'confirmed']).gte('end_at', nowIso); if (error) throw error; return count || 0; },
  };
}
