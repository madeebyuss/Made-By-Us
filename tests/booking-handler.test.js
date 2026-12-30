import test from 'node:test'; import assert from 'node:assert/strict';
import { createHandler, sha256 } from '../supabase/functions/booking/handler.js';
import { createGoogle } from '../supabase/functions/booking/google.js';
const NOW = new Date('2027-01-04T00:00:00Z');
function memStore() {
  let id = 0; const rows = []; let config = { settings: { timezone: 'Asia/Kolkata', slotMinutes: 30 }, hours: [], exceptions: [] };
  const active = (r) => r.status !== 'cancelled';
  return { rows, getConfig: async () => config, saveConfig: async (c) => { config = c; },
    listBookings: async ({ statuses } = {}) => rows.filter((r) => !statuses || statuses.includes(r.status)).map((r) => ({ ...r })),
    findBookingByRef: async (ref) => rows.find((r) => r.ref === ref) && { ...rows.find((r) => r.ref === ref) }, findBookingById: async (i) => rows.find((r) => r.id === i) && { ...rows.find((r) => r.id === i) },
    insertBooking: async (b) => { if (rows.some((r) => active(r) && r.startAt === b.startAt)) throw Object.assign(new Error('x'), { code: 'SLOT_TAKEN' }); const r = { id: 'id' + ++id, createdAt: 'x', ...b }; rows.push(r); return { ...r }; },
    updateBooking: async (i, p) => { const r = rows.find((x) => x.id === i); if (p.startAt && rows.some((x) => x !== r && active(x) && x.startAt === p.startAt)) throw Object.assign(new Error('x'), { code: 'SLOT_TAKEN' }); Object.assign(r, p); return { ...r }; },
    deleteBooking: async (i) => { rows.splice(rows.findIndex((x) => x.id === i), 1); }, countActiveByEmail: async (e) => rows.filter((r) => r.email === e && active(r)).length };
}
function fakeGoogle(o = {}) { const calls = []; return { calls, configured: () => o.configured !== false, freeBusy: async () => o.busy || [], createEvent: async (a) => { calls.push(['create', a]); if (o.failCreate) throw new Error('boom'); return { eventId: 'ev' + calls.length, meetUrl: 'https://meet.google.com/abc-defg-hij' }; }, updateEvent: async (...a) => { calls.push(['update', ...a]); if (o.failUpdate) throw new Error('boom'); }, deleteEvent: async (...a) => { calls.push(['delete', ...a]); } }; }
function setup(go = {}) { const store = memStore(), google = fakeGoogle(go), handle = createHandler({ store, google, verifyAdmin: async (t) => t === 'good-admin', env: { ALLOWED_ORIGINS: 'https://site.test', SITE_URL: 'https://site.test' }, now: () => NOW }); const call = (method, path, body, headers = {}) => handle(new Request('https://x.test/functions/v1/booking' + path, { method, headers: { origin: 'https://site.test', ...headers }, body: body ? JSON.stringify(body) : undefined })); return { store, google, call }; }
const SLOT = '2027-01-05T04:30:00.000Z', person = { name: 'Jane Doe', email: 'jane@example.com', company: 'Acme', notes: 'Need a site' };
test('slots endpoint lists working-hours slots', async () => { const { call } = setup(); const r = await call('GET', '/slots?date=2027-01-05'), j = await r.json(); assert.equal(r.status, 200); assert.equal(j.slots.length, 18); assert.equal(j.timezone, 'Asia/Kolkata'); assert.equal(r.headers.get('access-control-allow-origin'), 'https://site.test'); });
test('booking creates a confirmed Google event with a Meet link and invites the visitor', async () => {
  const { call, google, store } = setup(); const r = await call('POST', '/book', { ...person, start: SLOT }), j = await r.json();
  assert.equal(r.status, 201); assert.equal(j.booking.status, 'confirmed'); assert.equal(j.booking.meetUrl, 'https://meet.google.com/abc-defg-hij'); assert.ok(j.manageToken.length >= 40);
  const [, ev] = google.calls[0]; assert.equal(ev.attendeeEmail, 'jane@example.com'); assert.equal(ev.startIso, SLOT); assert.match(ev.description, /#manage=/);
  assert.notEqual(store.rows[0].manageTokenHash, j.manageToken); assert.equal(store.rows[0].manageTokenHash, await sha256(j.manageToken)); // token stored hashed
});
test('double booking is rejected and the slot disappears from availability', async () => { const { call } = setup(); assert.equal((await call('POST', '/book', { ...person, start: SLOT })).status, 201); const r2 = await call('POST', '/book', { ...person, email: 'other@example.com', start: SLOT }); assert.equal(r2.status, 409); const s = await (await call('GET', '/slots?date=2027-01-05')).json(); assert.ok(!s.slots.some((x) => x.start === SLOT)); });
test('Google busy time blocks booking', async () => { const { call } = setup({ busy: [{ start: '2027-01-05T04:00:00Z', end: '2027-01-05T05:00:00Z' }] }); assert.equal((await call('POST', '/book', { ...person, start: SLOT })).status, 409); });
test('calendar failure leaves no booking behind', async () => { const { call, store } = setup({ failCreate: true }); assert.equal((await call('POST', '/book', { ...person, start: SLOT })).status, 502); assert.equal(store.rows.length, 0); });
test('validation, honeypot, off-grid times, and unconfigured Google', async () => { const { call } = setup(); assert.equal((await call('POST', '/book', { name: 'J', email: 'bad', start: SLOT })).status, 422); assert.equal((await call('POST', '/book', { ...person, start: SLOT, website: 'spam' })).status, 400); assert.equal((await call('POST', '/book', { ...person, start: '2027-01-05T04:45:00.000Z' })).status, 409); assert.equal((await setup({ configured: false }).call('GET', '/slots?date=2027-01-05')).status, 503); });
test('per-email limit stops abuse', async () => { const { call } = setup(); for (const t of ['04:30', '05:00', '05:30']) assert.equal((await call('POST', '/book', { ...person, start: `2027-01-05T${t}:00.000Z` })).status, 201); assert.equal((await call('POST', '/book', { ...person, start: '2027-01-05T06:00:00.000Z' })).status, 429); });
test('visitor can view, reschedule and cancel with the private token only', async () => {
  const { call, google } = setup(); const b = await (await call('POST', '/book', { ...person, start: SLOT })).json(), { ref } = b.booking, token = b.manageToken;
  assert.equal((await call('GET', `/manage?ref=${ref}&token=wrong`)).status, 404); assert.equal((await call('GET', `/manage?ref=${ref}&token=${token}`)).status, 200);
  const NEW = '2027-01-06T05:00:00.000Z', rr = await call('POST', '/reschedule', { ref, token, start: NEW }); assert.equal(rr.status, 200); assert.equal((await rr.json()).booking.start, NEW); assert.equal(google.calls.at(-1)[0], 'update');
  assert.equal((await call('POST', '/reschedule', { ref, token, start: '2027-01-10T05:00:00.000Z' })).status, 409); // Sunday
  assert.equal((await call('POST', '/cancel', { ref, token: 'nope' })).status, 404); assert.equal((await call('POST', '/cancel', { ref, token })).status, 200); assert.equal(google.calls.at(-1)[0], 'delete');
  assert.equal((await (await call('GET', `/manage?ref=${ref}&token=${token}`)).json()).booking.status, 'cancelled'); assert.equal((await call('POST', '/book', { ...person, email: 'z@example.com', start: SLOT })).status, 201); // slot free again
});
test('failed calendar update keeps the original time', async () => { const s = setup(); const b = await (await s.call('POST', '/book', { ...person, start: SLOT })).json(); s.google.updateEvent = async () => { throw new Error('boom'); }; const r = await s.call('POST', '/reschedule', { ref: b.booking.ref, token: b.manageToken, start: '2027-01-06T05:00:00.000Z' }); assert.equal(r.status, 502); assert.equal(s.store.rows[0].startAt, SLOT); });
test('admin endpoints require an admin session', async () => {
  const { call } = setup(); assert.equal((await call('GET', '/admin/bookings')).status, 401); assert.equal((await call('GET', '/admin/bookings', null, { authorization: 'Bearer nope' })).status, 401);
  const A = { authorization: 'Bearer good-admin' }; const b = await (await call('POST', '/book', { ...person, start: SLOT })).json();
  const list = await (await call('GET', '/admin/bookings', null, A)).json(); assert.equal(list.bookings.length, 1); assert.equal(list.bookings[0].email, 'jane@example.com');
  assert.equal((await call('POST', '/admin/reschedule', { id: list.bookings[0].id, start: '2027-01-06T05:00:00.000Z' }, A)).status, 200); assert.equal((await call('POST', '/admin/cancel', { id: list.bookings[0].id }, A)).status, 200);
  const cfg = await (await call('GET', '/admin/config', null, A)).json(); assert.equal((await call('PUT', '/admin/config', { ...cfg, settings: { ...cfg.settings, slotMinutes: 7 } }, A)).status, 422);
  const ok = { ...cfg, settings: { ...cfg.settings, slotMinutes: 60 }, exceptions: [{ date: '2027-01-05' }] }; assert.equal((await call('PUT', '/admin/config', ok, A)).status, 200); assert.equal((await (await call('GET', '/slots?date=2027-01-05')).json()).slots.length, 0);
});
test('public responses never contain other visitors\' details', async () => { const { call } = setup(); await call('POST', '/book', { ...person, start: SLOT }); const t = await (await call('GET', '/slots?date=2027-01-05')).text(); assert.ok(!t.includes('jane') && !t.includes('Acme')); });
test('google client: token refresh, freeBusy, event with Meet request, update, delete (simulated fetch)', async () => {
  const log = []; const f = async (url, o = {}) => { log.push({ url: String(url), method: o.method || 'GET', body: o.body }); const u = String(url); const R = (b, s = 200) => ({ ok: s < 300, status: s, json: async () => b });
    if (u.includes('oauth2.googleapis.com')) return R({ access_token: 'tok', expires_in: 3600 }); if (u.endsWith('/freeBusy')) return R({ calendars: { cal: { busy: [{ start: 'a', end: 'b' }] } } });
    if (o.method === 'POST' && u.includes('/events')) return R({ id: 'e1', conferenceData: { createRequest: { status: { statusCode: 'pending' } } } }); if (u.includes('/events/e1') && (o.method || 'GET') === 'GET') return R({ id: 'e1', hangoutLink: 'https://meet.google.com/xyz' }); return R({}, 204); };
  const g = createGoogle({ GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's', GOOGLE_REFRESH_TOKEN: 'r', GOOGLE_CALENDAR_ID: 'cal' }, f); assert.equal(g.configured(), true);
  assert.deepEqual(await g.freeBusy('t1', 't2', 'Asia/Kolkata'), [{ start: 'a', end: 'b' }]);
  const ev = await g.createEvent({ summary: 'S', description: 'D', startIso: '2027-01-05T04:30:00Z', endIso: '2027-01-05T05:00:00Z', attendeeEmail: 'a@b.co', timezone: 'Asia/Kolkata', requestId: 'rq' }); assert.deepEqual(ev, { eventId: 'e1', meetUrl: 'https://meet.google.com/xyz' });
  const create = log.find((l) => l.method === 'POST' && l.url.includes('/events')); assert.ok(create.url.includes('conferenceDataVersion=1') && create.url.includes('sendUpdates=all')); const body = JSON.parse(create.body); assert.equal(body.conferenceData.createRequest.conferenceSolutionKey.type, 'hangoutsMeet'); assert.equal(body.attendees[0].email, 'a@b.co');
  await g.updateEvent('e1', { startIso: 'x', endIso: 'y', timezone: 'Asia/Kolkata' }); await g.deleteEvent('e1'); assert.equal(log.filter((l) => l.url.includes('oauth2')).length, 1); assert.deepEqual(createGoogle({}).missing().length, 4);
});
