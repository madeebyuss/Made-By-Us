// GENERATED from shared/booking-core.js by scripts/build-booking-core.mjs. Do not edit.
(function(){
// Pure scheduling logic shared by the website (preview mode), the admin panel and the backend function.
// No dependencies, no I/O. The backend copy in backend/supabase/functions/_shared/ is generated: run `npm run build:booking`.
const DEFAULT_SETTINGS = { timezone: 'Asia/Kolkata', slotMinutes: 30, bufferMinutes: 0, minNoticeHours: 4, maxDaysAhead: 60 };
// weekday 0 = Sunday. Defaults follow the support hours already stated in the agreement: Monday to Saturday, 10:00-19:00. Editable by admins.
const DEFAULT_HOURS = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, enabled: weekday !== 0, start: '10:00', end: '19:00' }));
const ACTIVE_STATUSES = ['pending', 'confirmed'];
const pad = (n) => String(n).padStart(2, '0');
const hm = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const isDateStr = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const date = new Date(`${s}T00:00:00.000Z`);
  return !Number.isNaN(+date) && date.toISOString().slice(0, 10) === s;
};
const dtfCache = new Map();
function dtf(tz) { if (!dtfCache.has(tz)) dtfCache.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })); return dtfCache.get(tz); }
function parts(ms, tz) { const p = {}; for (const x of dtf(tz).formatToParts(new Date(ms))) p[x.type] = x.value; return p; }
function offsetMinutes(ms, tz) { const p = parts(ms, tz); const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second); return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000); }
// Local wall-clock time in `tz` -> UTC Date (handles DST).
function zonedToUtc(dateStr, timeStr, tz) {
  const [y, m, d] = dateStr.split('-').map(Number), [hh, mm] = timeStr.split(':').map(Number), guess = Date.UTC(y, m - 1, d, hh, mm);
  let off = offsetMinutes(guess, tz), t = guess - off * 60000; const off2 = offsetMinutes(t, tz); if (off2 !== off) t = guess - off2 * 60000; return new Date(t);
}
function localParts(date, tz) { const p = parts(+date, tz); return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }; }
const weekdayOf = (dateStr) => new Date(dateStr + 'T00:00:00Z').getUTCDay();
function addDays(dateStr, n) { const d = new Date(dateStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function monthDates(month) { const [y, m] = month.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(); return Array.from({ length: n }, (_, i) => `${month}-${pad(i + 1)}`); }
const overlaps = (aS, aE, bS, bE) => aS < bE && bS < aE;
const toMs = (v) => (typeof v === 'number' ? v : Date.parse(v));
// Available slots for one local date. busy: [{start,end}] from Google freeBusy. bookings: [{startAt,endAt,status,id}] from the database.
function generateSlots({ date, settings = {}, hours = DEFAULT_HOURS, exceptions = [], busy = [], bookings = [], now = new Date(), ignoreBookingId = null }) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  if (!isDateStr(date)) return [];
  const rule = hours.find((h) => h.weekday === weekdayOf(date)); if (!rule || !rule.enabled) return [];
  const dayEx = exceptions.filter((e) => e.date === date); if (dayEx.some((e) => !e.start && !e.end)) return [];
  const earliest = +now + s.minNoticeHours * 3600000, latest = +now + s.maxDaysAhead * 86400000, buf = s.bufferMinutes * 60000, len = s.slotMinutes * 60000;
  const blocked = [
    ...dayEx.map((e) => [+zonedToUtc(date, e.start, s.timezone), +zonedToUtc(date, e.end, s.timezone)]),
    ...busy.map((b) => [toMs(b.start), toMs(b.end)]),
    ...bookings.filter((b) => ACTIVE_STATUSES.includes(b.status) && b.id !== ignoreBookingId).map((b) => [toMs(b.startAt), toMs(b.endAt)]),
  ];
  const out = [];
  for (let t = hm(rule.start); t + s.slotMinutes <= hm(rule.end); t += s.slotMinutes) {
    const time = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`, start = +zonedToUtc(date, time, s.timezone), end = start + len;
    if (start < earliest || start > latest) continue;
    if (blocked.some(([bs, be]) => overlaps(start - buf, end + buf, bs, be))) continue;
    out.push({ start: new Date(start).toISOString(), end: new Date(end).toISOString(), time });
  }
  return out;
}
// Dates in a month (YYYY-MM) that have at least one slot. busy/bookings may cover the whole month.
function datesWithSlots({ month, ...ctx }) { return monthDates(month).filter((date) => generateSlots({ ...ctx, date }).length > 0); }
function isSlotAvailable(startIso, ctx) { const tz = { ...DEFAULT_SETTINGS, ...ctx.settings }.timezone, d = new Date(startIso); if (Number.isNaN(+d)) return false; return generateSlots({ ...ctx, date: localParts(d, tz).date }).some((s) => s.start === d.toISOString()); }
function validateBookingInput(i = {}) {
  const e = {}, name = String(i.name ?? '').trim(), email = String(i.email ?? '').trim(), company = String(i.company ?? '').trim(), notes = String(i.notes ?? '').trim();
  if (name.length < 2 || name.length > 100) e.name = 'Please enter your full name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) e.email = 'Please enter a valid email address.';
  if (company.length > 120) e.company = 'Company name is too long.';
  if (notes.length > 1000) e.notes = 'Please keep this under 1000 characters.';
  if (Number.isNaN(Date.parse(i.start))) e.start = 'Please choose a time slot.';
  return { ok: !Object.keys(e).length, errors: e, value: { name, email: email.toLowerCase(), company, notes, start: i.start } };
}
function formatSlot(startIso, endIso, tz, locale = 'en-IN') {
  const d = new Date(startIso), e = new Date(endIso), f = (o) => new Intl.DateTimeFormat(locale, { timeZone: tz, ...o });
  return { date: f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d), shortDate: f({ weekday: 'short', day: 'numeric', month: 'short' }).format(d), time: f({ hour: 'numeric', minute: '2-digit', hour12: true }).format(d).toUpperCase(), endTime: f({ hour: 'numeric', minute: '2-digit', hour12: true }).format(e).toUpperCase(), zone: (f({ timeZoneName: 'short' }).formatToParts(d).find((p) => p.type === 'timeZoneName') || {}).value || tz };
}

window.MBUBooking={DEFAULT_SETTINGS,DEFAULT_HOURS,ACTIVE_STATUSES,hm,isDateStr,zonedToUtc,localParts,weekdayOf,addDays,monthDates,generateSlots,datesWithSlots,isSlotAvailable,validateBookingInput,formatSlot};
})();
