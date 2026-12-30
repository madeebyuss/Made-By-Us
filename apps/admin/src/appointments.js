// Admin: Appointments (bookings list, reschedule/cancel, availability, blocked dates).
// Two data modes:  LOCAL PREVIEW (default): sample data kept in this browser, clearly labelled, nothing real is created.
//                  LIVE: set window.MBU_BOOKING_ADMIN = { apiUrl, getToken: async () => accessToken } to use the secure booking function. Authorization is enforced by the server.
import { store } from './store.js';
import { DEFAULT_SETTINGS, DEFAULT_HOURS, generateSlots, localParts, formatSlot, hm } from '../../../shared/booking-core.js';
const $ = (q, c = document) => c.querySelector(q), $$ = (q, c = document) => [...c.querySelectorAll(q)];
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TZS = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Australia/Sydney', 'UTC'];
const live = () => !!(window.MBU_BOOKING_ADMIN && window.MBU_BOOKING_ADMIN.apiUrl);
function configureLiveBooking() {
  const apiUrl = import.meta.env?.VITE_BOOKING_API_URL;
  if (!store.remote || !apiUrl || window.MBU_BOOKING_ADMIN) return;
  window.MBU_BOOKING_ADMIN = {
    apiUrl,
    publicSlotsUrl: apiUrl,
    anonKey: import.meta.env?.VITE_SUPABASE_ANON_KEY || '',
    getToken: async () => {
      const { supabase } = await import('./supabase.js');
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      return data.session?.access_token || null;
    },
  };
}
async function http(path, opts = {}) {
  const c = window.MBU_BOOKING_ADMIN, token = c.getToken ? await c.getToken() : null; if (!token) throw new Error('Sign in with the existing admin authentication to use live bookings.');
  const headers = { 'content-type': 'application/json', authorization: 'Bearer ' + token, ...(c.anonKey ? { apikey: c.anonKey } : {}) };
  const r = await fetch(c.apiUrl.replace(/\/$/, '') + path, { ...opts, headers: { ...headers, ...opts.headers } }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error?.message || 'Request failed'); return j;
}
// ----- data layer (local preview vs live API)
const seed = () => { const d = new Date(), day = (n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }, mk = (ref, name, email, company, n, time, status) => { const start = new Date(`${day(n)}T${time}:00+05:30`); return { id: 'seed-' + ref, ref, name, email, company, notes: 'Sample booking for preview.', startAt: start.toISOString(), endAt: new Date(+start + 1800000).toISOString(), status, timezone: 'Asia/Kolkata', meetUrl: null, mock: true }; };
  return [mk('SAMPLE01', 'Sample Person A', 'sample.a@example.com', 'Sample Co', 2, '11:00', 'confirmed'), mk('SAMPLE02', 'Sample Person B', 'sample.b@example.com', '', 3, '15:30', 'pending'), mk('SAMPLE03', 'Sample Person C', 'sample.c@example.com', 'Example Ltd', 1, '10:00', 'cancelled')]; };
const local = {
  async list() { let l = store.get('bk_bookings', null); if (!l) { l = seed(); store.set('bk_bookings', l); } return l; },
  async config() { return { settings: store.get('bk_settings', DEFAULT_SETTINGS), hours: store.get('bk_hours', DEFAULT_HOURS), exceptions: store.get('bk_exceptions', []) }; },
  async saveConfig(c) { store.set('bk_settings', c.settings); store.set('bk_hours', c.hours); store.set('bk_exceptions', c.exceptions); },
  async cancel(id) { const l = await this.list(); l.find((b) => b.id === id).status = 'cancelled'; store.set('bk_bookings', l); },
  async reschedule(id, start) { const l = await this.list(), b = l.find((x) => x.id === id), c = await this.config(), len = (c.settings.slotMinutes || 30) * 60000; b.startAt = new Date(start).toISOString(); b.endAt = new Date(+new Date(start) + len).toISOString(); store.set('bk_bookings', l); },
  async slots(date, ignoreId) { const c = await this.config(); return generateSlots({ date, ...c, bookings: await this.list(), now: new Date(), ignoreBookingId: ignoreId }); },
};
const remote = {
  list: async () => (await http('/admin/bookings')).bookings.map((b) => ({ ...b, startAt: b.start, endAt: b.end })), config: () => http('/admin/config'),
  saveConfig: (c) => http('/admin/config', { method: 'PUT', body: JSON.stringify(c) }), cancel: (id) => http('/admin/cancel', { method: 'POST', body: JSON.stringify({ id }) }),
  reschedule: (id, start) => http('/admin/reschedule', { method: 'POST', body: JSON.stringify({ id, start }) }),
  async slots(date) { const c = window.MBU_BOOKING_ADMIN; if (!c.publicSlotsUrl) return []; const r = await fetch(`${c.publicSlotsUrl.replace(/\/$/, '')}/slots?date=${date}`, { headers: c.anonKey ? { apikey: c.anonKey } : {} }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error?.message || 'Could not load available times.'); return j.slots || []; },
};
const D = () => (live() ? remote : local);
export function initAppointments(h) {
  configureLiveBooking();
  const { mkSection, formDlg, ask, toast, RENDER } = h;
  const banner = () => (live() ? '<div class="note">Live mode: bookings and availability come from the secure booking service.</div>' : '<div class="note"><b>Local preview data.</b> These bookings and settings live only in this browser and are sample data. Configure <code>VITE_BOOKING_API_URL</code> in an authenticated remote admin build to connect the live service (see docs/BOOKING_SETUP.md).</div>');
  const badge = (s) => `<span class="tg ${s === 'confirmed' ? 'a' : s === 'pending' ? 'f' : 'x'}">${esc(s[0].toUpperCase() + s.slice(1))}</span>`;
  const when = (b) => { const f = formatSlot(b.startAt, b.endAt, b.timezone || 'Asia/Kolkata'); return `<b>${esc(f.shortDate)}</b><br><small style="color:var(--mut)">${esc(f.time)} – ${esc(f.endTime)} ${esc(f.zone)}</small>`; };
  // ---- bookings
  mkSection('bookings', 'Bookings', `<p class="mut">Calls booked through “Book a Call”.</p><div id="bk-banner"></div><div class="cards" id="bk-sum"></div><div class="bar"><input type="search" id="bk-q" placeholder="Search name, email, company, reference…" aria-label="Search bookings"><select id="bk-st" aria-label="Filter by status"><option value="">All statuses</option><option value="pending">Pending</option><option value="confirmed">Confirmed</option><option value="cancelled">Cancelled</option></select></div><div class="tw"><table id="bk-t"></table></div>`);
  let cache = [], bkReq = 0, avReq = 0;
  const renderBookings = async () => {
    const req = ++bkReq;
    $('#bk-banner').innerHTML = banner();
    $('#bk-sum').innerHTML = [['Pending', '—'], ['Confirmed', '—'], ['Cancelled', '—'], ['Total', '—']].map((x) => `<div class="cd"><small>${x[0]}</small><b>${x[1]}</b></div>`).join('');
    $('#bk-t').innerHTML = `<thead><tr><th>Ref</th><th>Visitor</th><th>When</th><th>Status</th><th>Meet</th><th></th></tr></thead><tbody><tr><td colspan="6" class="em" role="status" aria-live="polite">Loading bookings…</td></tr></tbody>`;
    let err = '';
    try { cache = await D().list(); } catch (e) { cache = []; err = e.message; }
    if (req !== bkReq) return;
    const q = $('#bk-q').value.toLowerCase(), st = $('#bk-st').value, n = (s) => cache.filter((b) => b.status === s).length;
    $('#bk-sum').innerHTML = [['Pending', n('pending')], ['Confirmed', n('confirmed')], ['Cancelled', n('cancelled')], ['Total', cache.length]].map((x) => `<div class="cd"><small>${x[0]}</small><b>${x[1]}</b></div>`).join('');
    const rows = cache.filter((b) => (!st || b.status === st) && (!q || [b.name, b.email, b.company, b.ref].join(' ').toLowerCase().includes(q))).sort((a, b) => a.startAt.localeCompare(b.startAt));
    $('#bk-t').innerHTML = `<thead><tr><th>Ref</th><th>Visitor</th><th>When</th><th>Status</th><th>Meet</th><th></th></tr></thead><tbody>${rows.length ? rows.map((b) => `<tr><td>${esc(b.ref)}${b.mock ? ' <span class="tg">Sample</span>' : ''}</td><td><b>${esc(b.name)}</b><br><small style="color:var(--mut)">${esc(b.email)}${b.company ? ' · ' + esc(b.company) : ''}</small></td><td>${when(b)}</td><td>${badge(b.status)}</td><td>${b.meetUrl ? `<a href="${esc(b.meetUrl)}" target="_blank" rel="noopener noreferrer">Open</a>` : '—'}</td><td style="white-space:nowrap"><button class="b o s" data-bv="${b.id}">View</button> ${b.status !== 'cancelled' ? `<button class="b o s" data-br="${b.id}">Reschedule</button> <button class="b o s" data-bc="${b.id}">Cancel</button>` : ''}</td></tr>`).join('') : `<tr><td colspan="6" class="em">${err ? esc(err) : 'No bookings yet. They will appear here when visitors book a call.'}</td></tr>`}</tbody>`;
  };
  RENDER.bookings = renderBookings; $('#bk-q').addEventListener('input', renderBookings); $('#bk-st').addEventListener('change', renderBookings);
  $('#bk-t').addEventListener('click', (e) => {
    const t = e.target, id = t.dataset.bv || t.dataset.br || t.dataset.bc; if (!id) return; const b = cache.find((x) => x.id === id);
    if (t.dataset.bv) { const f = formatSlot(b.startAt, b.endAt, b.timezone || 'Asia/Kolkata'); $('#gvt').textContent = 'Booking ' + b.ref; $('#gvb').innerHTML = `<dl><p><b>Status:</b> ${esc(b.status)}</p><p><b>When:</b> ${esc(f.date)}, ${esc(f.time)} – ${esc(f.endTime)} ${esc(f.zone)}</p><p><b>Visitor:</b> ${esc(b.name)} (${esc(b.email)})</p>${b.company ? `<p><b>Company:</b> ${esc(b.company)}</p>` : ''}${b.notes ? `<p><b>Requirements:</b> ${esc(b.notes)}</p>` : ''}<p><b>Google Meet:</b> ${b.meetUrl ? `<a href="${esc(b.meetUrl)}" target="_blank" rel="noopener noreferrer">${esc(b.meetUrl)}</a>` : 'not generated (live mode only)'}</p></dl>`; $('#gvw').showModal(); }
    if (t.dataset.bc) ask(`Cancel ${b.name}'s booking? ${live() ? 'The Google Calendar event will be removed and the visitor notified.' : ''}`, async () => { try { await D().cancel(id); toast('Booking cancelled.'); } catch (er) { toast(er.message, false); } renderBookings(); });
    if (t.dataset.br) reschedule(b);
  });
  async function reschedule(b) {
    const c = await D().config(), tz = c.settings.timezone || 'Asia/Kolkata', cur = localParts(new Date(b.startAt), tz);
    formDlg('Reschedule ' + b.ref, [{ k: 'date', l: 'New date', t: 'date', req: 1 }, { k: 'time', l: 'Available time', t: 'select', o: [['', 'Select a date to load times']] }], { date: cur.date }, () => {});
    const sel = $('#g-time'), dt = $('#g-date'), load = async () => { const s = dt.value ? await D().slots(dt.value, b.id) : []; sel.innerHTML = s.length ? s.map((x) => `<option value="${x.start}">${esc(formatSlot(x.start, x.end, tz).time)}</option>`).join('') : '<option value="">No times available that day</option>'; };
    dt.addEventListener('change', load); load();
    $('#gdf').onsubmit = async (e) => { e.preventDefault(); if (!sel.value) { $('#gdm').textContent = 'Choose a date with an available time.'; return; } try { await D().reschedule(b.id, sel.value); $('#gdlg').close(); toast('Booking rescheduled.'); } catch (er) { $('#gdm').textContent = er.message; return; } renderBookings(); };
  }
  // ---- availability
  mkSection('availability', 'Availability', `<p class="mut">Working hours, slot length and blocked dates used by “Book a Call”.</p><div id="av-banner"></div><div id="av-host"></div>`);
  const renderAvail = async () => {
    const req = ++avReq;
    $('#av-banner').innerHTML = banner();
    $('#av-host').innerHTML = `<div class="pn"><p class="em" role="status" aria-live="polite">Loading availability…</p></div>`;
    let c; try { c = await D().config(); } catch (e) { if (req !== avReq) return; $('#av-host').innerHTML = `<div class="pn"><p class="em">${esc(e.message)}</p></div>`; return; }
    if (req !== avReq) return;
    const s = c.settings, hrs = [1, 2, 3, 4, 5, 6, 0].map((d) => c.hours.find((x) => x.weekday === d));
    $('#av-host').innerHTML = `<form id="av-form" class="pn"><h2>Weekly working hours</h2>${hrs.map((x) => `<div class="line"><label style="display:flex;gap:.6rem;align-items:center;font-size:1rem;color:inherit"><input type="checkbox" data-en="${x.weekday}" ${x.enabled ? 'checked' : ''} style="width:auto"> ${DAYS[x.weekday]}</label><span><input type="time" data-st="${x.weekday}" value="${x.start}" style="width:auto" aria-label="${DAYS[x.weekday]} start"> to <input type="time" data-en2="${x.weekday}" value="${x.end}" style="width:auto" aria-label="${DAYS[x.weekday]} end"></span></div>`).join('')}
      <h2 style="margin-top:1.2rem">Booking rules</h2><div class="db" style="padding:.8rem 0;max-height:none"><label>Time zone<select id="av-tz">${[...new Set([s.timezone, ...TZS])].map((z) => `<option ${z === s.timezone ? 'selected' : ''}>${z}</option>`).join('')}</select></label><label>Call length (minutes)<select id="av-len">${[15, 30, 45, 60].map((n) => `<option ${n === s.slotMinutes ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Buffer between calls (minutes)<input type="number" id="av-buf" min="0" max="120" value="${s.bufferMinutes}"></label><label>Minimum notice (hours)<input type="number" id="av-notice" min="0" max="336" value="${s.minNoticeHours}"></label><label>Bookable up to (days ahead)<input type="number" id="av-ahead" min="1" max="365" value="${s.maxDaysAhead}"></label></div><p class="msg e" id="av-msg" role="alert"></p><button class="b" type="submit">Save availability</button></form>
      <div class="pn"><div class="panel-head" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.8rem"><h2>Unavailable dates and times</h2><button class="b o s" id="ex-add">+ Block a date or time</button></div><div class="tw"><table><thead><tr><th>Date</th><th>Time</th><th>Reason</th><th></th></tr></thead><tbody>${c.exceptions.length ? c.exceptions.map((x, i) => `<tr><td>${esc(x.date)}</td><td>${x.start ? esc(x.start + ' – ' + x.end) : 'Whole day'}</td><td>${esc(x.reason || '—')}</td><td><button class="b o s" data-xdel="${i}">Remove</button></td></tr>`).join('') : '<tr><td colspan="4" class="em">Nothing blocked.</td></tr>'}</tbody></table></div></div>`;
    const collect = () => ({ settings: { timezone: $('#av-tz').value, slotMinutes: +$('#av-len').value, bufferMinutes: +$('#av-buf').value, minNoticeHours: +$('#av-notice').value, maxDaysAhead: +$('#av-ahead').value }, hours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ weekday: d, enabled: $(`[data-en="${d}"]`).checked, start: $(`[data-st="${d}"]`).value, end: $(`[data-en2="${d}"]`).value })), exceptions: c.exceptions });
    const save = async (cfg, ok) => { try { await D().saveConfig(cfg); toast(ok); } catch (e) { toast(e.message, false); } renderAvail(); };
    $('#av-form').addEventListener('submit', (e) => { e.preventDefault(); const cfg = collect(), bad = cfg.hours.find((x) => x.enabled && (!x.start || !x.end || hm(x.start) >= hm(x.end))); if (bad) { $('#av-msg').textContent = `${DAYS[bad.weekday]}: end time must be after start time.`; return; } if (cfg.settings.minNoticeHours < 0 || cfg.settings.maxDaysAhead < 1) { $('#av-msg').textContent = 'Check the booking rules.'; return; } save(cfg, 'Availability saved.'); });
    $('#ex-add').onclick = () => formDlg('Block a date or time', [{ k: 'date', l: 'Date', t: 'date', req: 1 }, { k: 'start', l: 'From (leave empty to block the whole day)', t: 'time' }, { k: 'end', l: 'Until', t: 'time' }, { k: 'reason', l: 'Reason (internal)' }], {}, (o) => { if ((o.start || o.end) && (!o.start || !o.end || hm(o.start) >= hm(o.end))) throw new Error('Enter both times, with the end after the start.'); c.exceptions.push({ date: o.date, start: o.start || null, end: o.end || null, reason: o.reason }); save({ ...collect(), exceptions: c.exceptions }, 'Blocked.'); });
    $$('[data-xdel]').forEach((b) => (b.onclick = () => ask('Remove this block?', () => { c.exceptions.splice(+b.dataset.xdel, 1); save({ ...collect(), exceptions: c.exceptions }, 'Removed.'); })));
  };
  RENDER.availability = renderAvail;
}
