import test from 'node:test'; import assert from 'node:assert/strict';
import { generateSlots, datesWithSlots, zonedToUtc, localParts, isSlotAvailable, validateBookingInput, DEFAULT_HOURS, addDays, formatSlot, isDateStr } from '../shared/booking-core.js';
const now = new Date('2027-01-04T00:00:00Z'); // Monday 05:30 IST
const base = { settings: { timezone: 'Asia/Kolkata', slotMinutes: 30, minNoticeHours: 4, maxDaysAhead: 60 }, hours: DEFAULT_HOURS, now };
test('date validation rejects impossible calendar dates', () => {
  assert.equal(isDateStr('2027-02-28'), true);
  assert.equal(isDateStr('2028-02-29'), true);
  assert.equal(isDateStr('2027-02-29'), false);
  assert.equal(isDateStr('2027-02-30'), false);
  assert.equal(isDateStr('2027-13-01'), false);
  assert.deepEqual(generateSlots({ ...base, date: '2027-02-30' }), []);
});
test('IST conversion round-trips', () => { const d = zonedToUtc('2027-01-05', '10:00', 'Asia/Kolkata'); assert.equal(d.toISOString(), '2027-01-05T04:30:00.000Z'); assert.deepEqual(localParts(d, 'Asia/Kolkata'), { date: '2027-01-05', time: '10:00' }); });
test('DST-aware zones convert correctly', () => { assert.equal(zonedToUtc('2027-07-01', '09:00', 'America/New_York').toISOString(), '2027-07-01T13:00:00.000Z'); assert.equal(zonedToUtc('2027-01-04', '09:00', 'America/New_York').toISOString(), '2027-01-04T14:00:00.000Z'); });
test('working-hours slots: Mon-Sat 10:00-19:00 gives 18 half-hour slots; Sunday none', () => { const mon = generateSlots({ ...base, date: '2027-01-05' }); assert.equal(mon.length, 18); assert.equal(mon[0].time, '10:00'); assert.equal(mon.at(-1).time, '18:30'); assert.equal(generateSlots({ ...base, date: '2027-01-10' }).length, 0); });
test('minimum notice and max horizon are enforced', () => { const same = generateSlots({ ...base, date: '2027-01-04', now: new Date('2027-01-04T05:00:00Z') }); assert.ok(same.every((s) => +new Date(s.start) >= +new Date('2027-01-04T09:00:00Z'))); assert.equal(generateSlots({ ...base, date: addDays('2027-01-04', 90) }).length, 0); });
test('Google busy times and existing bookings remove slots (no double booking)', () => {
  const busy = [{ start: '2027-01-05T05:00:00Z', end: '2027-01-05T06:00:00Z' }]; // 10:30-11:30 IST
  const bookings = [{ id: 'b1', status: 'confirmed', startAt: '2027-01-05T08:30:00Z', endAt: '2027-01-05T09:00:00Z' }, { id: 'b2', status: 'cancelled', startAt: '2027-01-05T09:00:00Z', endAt: '2027-01-05T09:30:00Z' }]; // 14:00 IST booked, 14:30 cancelled
  const t = generateSlots({ ...base, date: '2027-01-05', busy, bookings }).map((s) => s.time);
  assert.ok(!t.includes('10:30') && !t.includes('11:00') && t.includes('10:00') && t.includes('11:30') && !t.includes('14:00') && t.includes('14:30'));
  assert.ok(generateSlots({ ...base, date: '2027-01-05', bookings, ignoreBookingId: 'b1' }).some((s) => s.time === '14:00'));
});
test('blocked dates and blocked time ranges', () => { assert.equal(generateSlots({ ...base, date: '2027-01-05', exceptions: [{ date: '2027-01-05' }] }).length, 0); const t = generateSlots({ ...base, date: '2027-01-05', exceptions: [{ date: '2027-01-05', start: '13:00', end: '15:00' }] }).map((s) => s.time); assert.ok(!t.includes('13:00') && !t.includes('14:30') && t.includes('15:00') && t.includes('12:30')); });
test('buffer keeps gaps around meetings', () => { const bookings = [{ id: 'x', status: 'confirmed', startAt: '2027-01-05T06:30:00Z', endAt: '2027-01-05T07:00:00Z' }]; const t = generateSlots({ ...base, settings: { ...base.settings, bufferMinutes: 15 }, date: '2027-01-05', bookings }).map((s) => s.time); assert.ok(!t.includes('12:00') && !t.includes('11:30') && !t.includes('12:30') && t.includes('11:00') && t.includes('13:00')); });
test('datesWithSlots and isSlotAvailable', () => { const d = datesWithSlots({ ...base, month: '2027-01' }); assert.ok(d.includes('2027-01-05') && !d.includes('2027-01-10') && !d.includes('2027-01-03')); assert.equal(isSlotAvailable('2027-01-05T04:30:00.000Z', base), true); assert.equal(isSlotAvailable('2027-01-05T04:45:00.000Z', base), false); });
test('input validation', () => { assert.equal(validateBookingInput({ name: 'A', email: 'x', start: 'nope' }).ok, false); const r = validateBookingInput({ name: ' Jane Doe ', email: 'Jane@Example.com', start: '2027-01-05T04:30:00.000Z' }); assert.ok(r.ok && r.value.email === 'jane@example.com' && r.value.name === 'Jane Doe'); });
test('slot formatting uses the business time zone', () => { const f = formatSlot('2027-01-05T04:30:00.000Z', '2027-01-05T05:00:00.000Z', 'Asia/Kolkata'); assert.match(f.time, /10:00/); assert.equal(f.zone, 'IST'); });
