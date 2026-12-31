// Boots the real admin bundle in jsdom and exercises local fixtures without touching production data.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { JSDOM } from 'jsdom'; import { build } from 'esbuild'; import { webcrypto } from 'node:crypto';
const root = new URL('../apps/admin/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
test('appointments: list, filter, cancel, availability save and block', async () => {
  const out = await build({ entryPoints: [root + 'src/main.js'], bundle: true, format: 'iife', write: false, outdir: 'out', loader: { '.css': 'empty' }, logLevel: 'silent' });
  const html = fs.readFileSync(root + 'index.html', 'utf8').replace(/<script type="module"[^>]*><\/script>/, '');
  const w = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://admin.test/' }).window;
  Object.defineProperty(w, 'crypto', { value: webcrypto }); w.TextEncoder = TextEncoder; w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); }; w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  w.HTMLCanvasElement.prototype.getContext = () => ({ setTransform() {}, beginPath() {}, rect() {}, clip() {}, strokeStyle: '', lineWidth: 0, lineJoin: '', stroke() {}, addImage() {}, measureText: () => ({ width: 0 }) });
  w.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';
  const errs = []; w.addEventListener('error', (e) => errs.push(e.message)); w.eval(out.outputFiles.find((f) => f.path.endsWith('.js')).text);
  const $ = (q) => w.document.querySelector(q), tick = (ms = 60) => new Promise((r) => setTimeout(r, ms)), submit = (el) => el.dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(150);
  $('#gp').value = 'correct-horse'; $('#gp2').value = 'correct-horse'; submit($('#gf')); await tick(150);
  assert.ok($('#p-bookings') && $('#p-availability')); assert.ok([...w.document.querySelectorAll('#sb a')].some((a) => a.textContent === 'Meeting Requests') && [...w.document.querySelectorAll('#sb a')].some((a) => a.textContent === 'Availability'));
  const inquiryHeading = [...w.document.querySelectorAll('#sb h4')].find(heading => heading.textContent === 'Inquiries');
  assert.ok(inquiryHeading);
  const inquiryLinks = [];
  for (let node = inquiryHeading.nextElementSibling; node && node.tagName !== 'H4'; node = node.nextElementSibling) {
    if (node.tagName === 'A') inquiryLinks.push(node.textContent);
  }
  assert.deepEqual(inquiryLinks, ['Phone Call Back', 'Start a Project', 'Meeting Requests']);
  w.location.hash = '#/bookings'; await tick(120);
  assert.match($('#bk-banner').textContent, /Local preview mode/); assert.equal(w.document.querySelectorAll('#bk-t tbody tr').length, 1); assert.match($('#bk-t tbody').textContent, /No bookings yet/); assert.equal(w.localStorage.getItem('mbu_bk_bookings'), null);
  w.localStorage.setItem('mbu_bk_bookings', JSON.stringify([
    { id: 'preview-1', ref: 'PREVIEW01', name: 'Preview Person A', email: 'preview.a@example.test', startAt: '2027-01-05T05:30:00.000Z', endAt: '2027-01-05T06:00:00.000Z', status: 'confirmed', timezone: 'Asia/Kolkata' },
    { id: 'preview-2', ref: 'PREVIEW02', name: 'Preview Person B', email: 'preview.b@example.test', startAt: '2027-01-06T05:30:00.000Z', endAt: '2027-01-06T06:00:00.000Z', status: 'pending', timezone: 'Asia/Kolkata' },
    { id: 'preview-3', ref: 'PREVIEW03', name: 'Preview Person C', email: 'preview.c@example.test', startAt: '2027-01-07T05:30:00.000Z', endAt: '2027-01-07T06:00:00.000Z', status: 'cancelled', timezone: 'Asia/Kolkata' },
  ]));
  $('#bk-q').dispatchEvent(new w.Event('input')); await tick(120);
  assert.equal(w.document.querySelectorAll('#bk-t tbody tr').length, 3); assert.match($('#bk-sum').textContent, /Pending\s*1/); assert.match($('#bk-t').textContent, /Preview Person/);
  $('#bk-sort').value = 'desc'; $('#bk-sort').dispatchEvent(new w.Event('change')); await tick();
  assert.equal($('#bk-t tbody tr:first-child td').textContent, 'PREVIEW03');
  $('#bk-sort').value = 'asc'; $('#bk-sort').dispatchEvent(new w.Event('change')); await tick();
  assert.equal($('#bk-t tbody tr:first-child td').textContent, 'PREVIEW01');
  $('#bk-st').value = 'confirmed'; $('#bk-st').dispatchEvent(new w.Event('change')); await tick(); assert.equal(w.document.querySelectorAll('#bk-t tbody tr').length, 1); $('#bk-st').value = ''; $('#bk-st').dispatchEvent(new w.Event('change')); await tick();
  w.document.querySelector('[data-bc]').click(); await tick(); assert.equal($('#gcf').hasAttribute('open'), true); $('#gcy').click(); await tick(150);
  assert.match($('#bk-sum').textContent, /Cancelled\s*2/);
  w.document.querySelector('[data-bv]').click(); assert.match($('#gvb').textContent, /not generated \(live mode only\)/);
  w.location.hash = '#/availability'; await tick(150); assert.equal(w.document.querySelectorAll('[data-en]').length, 7);
  $('[data-en="6"]').checked = false; $('#av-len').value = '60'; submit($('#av-form')); await tick(150);
  const cfg = JSON.parse(w.localStorage.getItem('mbu_bk_hours')); assert.equal(cfg.find((h) => h.weekday === 6).enabled, false); assert.equal(JSON.parse(w.localStorage.getItem('mbu_bk_settings')).slotMinutes, 60);
  $('[data-st="1"]').value = '20:00'; submit($('#av-form')); await tick(); assert.match($('#av-msg').textContent, /end time must be after start/);
  $('#ex-add').click(); $('#g-date').value = '2027-02-01'; submit($('#gdf')); await tick(150); assert.equal(JSON.parse(w.localStorage.getItem('mbu_bk_exceptions')).length, 1); assert.match($('#av-host').textContent, /Whole day/);
  let configCalls = 0;
  const liveBooking = { id: 'live-1', ref: 'LIVE01', name: 'Local Fixture', email: 'fixture@example.test', start: '2027-01-05T05:30:00.000Z', end: '2027-01-05T06:00:00.000Z', status: 'confirmed', timezone: 'Asia/Kolkata' };
  const liveConfig = { settings: { timezone: 'Asia/Kolkata', slotMinutes: 30, bufferMinutes: 0, minNoticeHours: 0, maxDaysAhead: 60 }, hours: Array.from({ length: 7 }, (_, weekday) => ({ weekday, enabled: true, start: '10:00', end: '19:00' })), exceptions: [] };
  w.MBU_BOOKING_ADMIN = { apiUrl: 'https://booking.test', publicSlotsUrl: 'https://booking.test', getToken: async () => 'local-test-token' };
  w.fetch = async url => {
    if (url.endsWith('/admin/bookings')) return { ok: true, json: async () => ({ bookings: [liveBooking] }) };
    if (url.endsWith('/admin/config')) {
      configCalls += 1;
      return configCalls === 1
        ? { ok: false, json: async () => ({ error: { message: 'Availability configuration unavailable.' } }) }
        : { ok: true, json: async () => liveConfig };
    }
    if (url.includes('/slots?date=')) return { ok: false, json: async () => ({ error: { message: 'Available times unavailable.' } }) };
    throw new Error(`Unexpected mocked booking request: ${url}`);
  };
  w.location.hash = '#/bookings'; await tick(150);
  w.location.hash = '#/availability'; await tick(150);
  assert.match($('#av-host').textContent, /Availability configuration unavailable/);
  w.location.hash = '#/bookings'; await tick(150);
  w.document.querySelector('#bk-t [data-br]').click(); await tick(150);
  assert.match($('#gdm').textContent, /Available times unavailable/);
  assert.match($('#g-time').textContent, /Could not load available times/);
  assert.deepEqual(errs, []);
});
