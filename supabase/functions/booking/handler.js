// Booking API: framework-free request handler. All I/O is injected (store, google, auth) so it can be unit-tested without Google or a database.
import { DEFAULT_SETTINGS, DEFAULT_HOURS, generateSlots, datesWithSlots, isSlotAvailable, validateBookingInput, monthDates, localParts, isDateStr, hm } from '../_shared/booking-core.js';
const enc = new TextEncoder(), hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const rand = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const MAX_ACTIVE_PER_EMAIL = 3;
export function createHandler({ store, google, verifyAdmin, env = {}, now = () => new Date() }) {
  const origins = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const cors = (req) => { const o = req.headers.get('origin'); return { 'access-control-allow-origin': o && origins.includes(o) ? o : origins[0] || 'null', 'access-control-allow-headers': 'content-type, authorization, apikey', 'access-control-allow-methods': 'GET, POST, PUT, OPTIONS', vary: 'origin' }; };
  const json = (req, status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors(req) } });
  const err = (req, status, code, message, extra) => json(req, status, { error: { code, message, ...extra } });
  async function cfg() { const c = await store.getConfig(); return { settings: { ...DEFAULT_SETTINGS, ...(c.settings || {}) }, hours: c.hours?.length ? c.hours : DEFAULT_HOURS, exceptions: c.exceptions || [] }; }
  async function context(c, fromIso, toIso, ignoreBookingId) {
    const bookings = await store.listBookings({ from: fromIso, to: toIso, statuses: ['pending', 'confirmed'] });
    const busy = google.configured() ? await google.freeBusy(fromIso, toIso, c.settings.timezone) : [];
    return { settings: c.settings, hours: c.hours, exceptions: c.exceptions, busy, bookings, now: now(), ignoreBookingId };
  }
  const dayRange = (c, date) => [new Date(Date.parse(date + 'T00:00:00Z') - 86400000).toISOString(), new Date(Date.parse(date + 'T00:00:00Z') + 2 * 86400000).toISOString()];
  const publicBooking = (b) => ({ ref: b.ref, status: b.status, start: b.startAt, end: b.endAt, name: b.name, meetUrl: b.meetUrl || null, timezone: b.timezone });
  const adminBooking = (b) => ({ id: b.id, ref: b.ref, status: b.status, start: b.startAt, end: b.endAt, name: b.name, email: b.email, company: b.company, notes: b.notes, meetUrl: b.meetUrl || null, timezone: b.timezone, googleEventId: b.googleEventId || null, createdAt: b.createdAt });
  async function readBody(req) { const t = await req.text(); if (t.length > 20000) throw Object.assign(new Error('too_large'), { status: 413 }); try { return t ? JSON.parse(t) : {}; } catch { throw Object.assign(new Error('bad_json'), { status: 400 }); } }
  async function authorize(req, b) { const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''); if (!t || !(await verifyAdmin(t))) return false; return true; }
  async function ownBooking(ref, token) { const b = ref && token ? await store.findBookingByRef(String(ref)) : null; return b && b.manageTokenHash === (await sha256(String(token))) ? b : null; }
  // ---- core operations
  async function create(req, input) {
    if (input.website) return err(req, 400, 'rejected', 'Request rejected.'); // honeypot
    const v = validateBookingInput(input); if (!v.ok) return err(req, 422, 'validation', 'Please check the highlighted fields.', { fields: v.errors });
    if (!google.configured()) return err(req, 503, 'not_configured', 'Booking is not available yet.');
    const c = await cfg(), start = new Date(v.value.start), end = new Date(+start + c.settings.slotMinutes * 60000), [f, t] = dayRange(c, localParts(start, c.settings.timezone).date);
    if (!isSlotAvailable(start.toISOString(), await context(c, f, t))) return err(req, 409, 'slot_unavailable', 'That time is no longer available. Please choose another slot.');
    if ((await store.countActiveByEmail(v.value.email, now().toISOString())) >= MAX_ACTIVE_PER_EMAIL) return err(req, 429, 'too_many', 'This email already has several upcoming bookings.');
    const ref = rand(4).toUpperCase(), token = rand(24);
    let row; try { row = await store.insertBooking({ ref, manageTokenHash: await sha256(token), name: v.value.name, email: v.value.email, company: v.value.company, notes: v.value.notes, startAt: start.toISOString(), endAt: end.toISOString(), status: 'pending', timezone: c.settings.timezone }); }
    catch (e) { if (e.code === 'SLOT_TAKEN') return err(req, 409, 'slot_unavailable', 'That time was just booked. Please choose another slot.'); throw e; }
    try {
      const manage = `${env.SITE_URL || ''}/#manage=${ref}.${token}`;
      const ev = await google.createEvent({ summary: `Call with ${v.value.name}${v.value.company ? ' (' + v.value.company + ')' : ''} | Made By Us`, description: `Booked via the Made By Us website.\n\n${v.value.notes ? 'Notes: ' + v.value.notes + '\n\n' : ''}Reschedule or cancel: ${manage}`, startIso: row.startAt, endIso: row.endAt, attendeeEmail: v.value.email, timezone: c.settings.timezone, requestId: row.ref + '-' + rand(4) });
      row = await store.updateBooking(row.id, { status: 'confirmed', googleEventId: ev.eventId, meetUrl: ev.meetUrl });
    } catch (e) { await store.deleteBooking(row.id); return err(req, 502, 'calendar_error', 'We could not create the calendar event. Please try again shortly.'); }
    return json(req, 201, { booking: publicBooking(row), manageToken: token, meetLinkReady: !!row.meetUrl });
  }
  async function reschedule(req, b, startIso) {
    if (b.status !== 'confirmed') return err(req, 409, 'not_reschedulable', 'Only confirmed bookings can be rescheduled.');
    const c = await cfg(), start = new Date(startIso); if (Number.isNaN(+start)) return err(req, 422, 'validation', 'Please choose a time slot.');
    const end = new Date(+start + c.settings.slotMinutes * 60000), [f, t] = dayRange(c, localParts(start, c.settings.timezone).date);
    if (!isSlotAvailable(start.toISOString(), await context(c, f, t, b.id))) return err(req, 409, 'slot_unavailable', 'That time is not available.');
    try { await store.updateBooking(b.id, { startAt: start.toISOString(), endAt: end.toISOString() }); } catch (e) { if (e.code === 'SLOT_TAKEN') return err(req, 409, 'slot_unavailable', 'That time was just booked.'); throw e; }
    try { await google.updateEvent(b.googleEventId, { startIso: start.toISOString(), endIso: end.toISOString(), timezone: c.settings.timezone }); }
    catch { await store.updateBooking(b.id, { startAt: b.startAt, endAt: b.endAt }); return err(req, 502, 'calendar_error', 'We could not update the calendar event. Your original time is unchanged.'); }
    return null;
  }
  async function cancel(req, b) { if (b.status === 'cancelled') return null; try { if (b.googleEventId) await google.deleteEvent(b.googleEventId); } catch { return err(req, 502, 'calendar_error', 'We could not cancel the calendar event. Please try again.'); } await store.updateBooking(b.id, { status: 'cancelled' }); return null; }
  function validConfig(x) {
    const s = x.settings || {}, okHours = Array.isArray(x.hours) && x.hours.length === 7 && x.hours.every((h) => Number.isInteger(h.weekday) && /^\d\d:\d\d$/.test(h.start) && /^\d\d:\d\d$/.test(h.end) && hm(h.start) < hm(h.end)), okEx = Array.isArray(x.exceptions) && x.exceptions.every((e) => isDateStr(e.date) && ((!e.start && !e.end) || (/^\d\d:\d\d$/.test(e.start) && /^\d\d:\d\d$/.test(e.end) && hm(e.start) < hm(e.end))));
    let tzOk = true; try { new Intl.DateTimeFormat('en', { timeZone: s.timezone }); } catch { tzOk = false; }
    return tzOk && okHours && okEx && [15, 30, 45, 60].includes(s.slotMinutes) && s.bufferMinutes >= 0 && s.bufferMinutes <= 120 && s.minNoticeHours >= 0 && s.minNoticeHours <= 336 && s.maxDaysAhead >= 1 && s.maxDaysAhead <= 365;
  }
  // ---- router
  return async function handle(req) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    try {
      const url = new URL(req.url), path = ((url.pathname.match(/\/booking(?=\/|$)(.*)$/) || [])[1] || '/').replace(/\/+$/, '') || '/', q = url.searchParams, m = req.method;
      if (m === 'GET' && path === '/slots') { const date = q.get('date'); if (!isDateStr(date || '')) return err(req, 400, 'bad_request', 'date must be YYYY-MM-DD.'); if (!google.configured()) return err(req, 503, 'not_configured', 'Booking is not available yet.'); const c = await cfg(), [f, t] = dayRange(c, date); return json(req, 200, { timezone: c.settings.timezone, slotMinutes: c.settings.slotMinutes, slots: generateSlots({ ...(await context(c, f, t)), date }) }); }
      if (m === 'GET' && path === '/availability') { const month = q.get('month'); if (!/^\d{4}-\d{2}$/.test(month || '')) return err(req, 400, 'bad_request', 'month must be YYYY-MM.'); if (!google.configured()) return err(req, 503, 'not_configured', 'Booking is not available yet.'); const c = await cfg(), d = monthDates(month), [f] = dayRange(c, d[0]), [, t] = dayRange(c, d.at(-1)); return json(req, 200, { timezone: c.settings.timezone, dates: datesWithSlots({ ...(await context(c, f, t)), month }) }); }
      if (m === 'POST' && path === '/book') return await create(req, await readBody(req));
      if (m === 'GET' && path === '/manage') { const b = await ownBooking(q.get('ref'), q.get('token')); return b ? json(req, 200, { booking: publicBooking(b) }) : err(req, 404, 'not_found', 'Booking not found.'); }
      if (m === 'POST' && path === '/cancel') { const x = await readBody(req), b = await ownBooking(x.ref, x.token); if (!b) return err(req, 404, 'not_found', 'Booking not found.'); return (await cancel(req, b)) || json(req, 200, { ok: true }); }
      if (m === 'POST' && path === '/reschedule') { const x = await readBody(req), b = await ownBooking(x.ref, x.token); if (!b) return err(req, 404, 'not_found', 'Booking not found.'); return (await reschedule(req, b, x.start)) || json(req, 200, { booking: publicBooking(await store.findBookingByRef(b.ref)) }); }
      if (path.startsWith('/admin')) {
        if (!(await authorize(req))) return err(req, 401, 'unauthorized', 'Sign in as an administrator.');
        if (m === 'GET' && path === '/admin/bookings') return json(req, 200, { bookings: (await store.listBookings({ from: q.get('from') || undefined, to: q.get('to') || undefined })).map(adminBooking) });
        if (m === 'GET' && path === '/admin/config') return json(req, 200, await cfg());
        if (m === 'PUT' && path === '/admin/config') { const x = await readBody(req); if (!validConfig(x)) return err(req, 422, 'validation', 'Invalid availability settings.'); await store.saveConfig({ settings: x.settings, hours: x.hours, exceptions: x.exceptions }); return json(req, 200, { ok: true }); }
        if (m === 'POST' && path === '/admin/cancel') { const x = await readBody(req), b = await store.findBookingById(String(x.id)); if (!b) return err(req, 404, 'not_found', 'Booking not found.'); return (await cancel(req, b)) || json(req, 200, { ok: true }); }
        if (m === 'POST' && path === '/admin/reschedule') { const x = await readBody(req), b = await store.findBookingById(String(x.id)); if (!b) return err(req, 404, 'not_found', 'Booking not found.'); return (await reschedule(req, b, x.start)) || json(req, 200, { booking: adminBooking(await store.findBookingById(b.id)) }); }
      }
      return err(req, 404, 'not_found', 'Not found.');
    } catch (e) { if (e.status) return err(req, e.status, 'bad_request', 'Invalid request.'); console.error('booking_error', e?.message); return err(req, 500, 'server_error', 'Something went wrong.'); }
  };
}
