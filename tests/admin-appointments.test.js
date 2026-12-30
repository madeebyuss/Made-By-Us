// Boots the real admin bundle in jsdom and exercises Appointments in LOCAL PREVIEW mode (sample data, no backend).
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
  assert.ok($('#p-bookings') && $('#p-availability')); assert.ok([...w.document.querySelectorAll('#sb a')].some((a) => a.textContent === 'Bookings') && [...w.document.querySelectorAll('#sb a')].some((a) => a.textContent === 'Availability'));
  w.location.hash = '#/bookings'; await tick(120);
  assert.match($('#bk-banner').textContent, /Local preview data/); assert.equal(w.document.querySelectorAll('#bk-t tbody tr').length, 3); assert.match($('#bk-sum').textContent, /Pending\s*1/); assert.match($('#bk-t').textContent, /Sample/);
  $('#bk-st').value = 'confirmed'; $('#bk-st').dispatchEvent(new w.Event('change')); await tick(); assert.equal(w.document.querySelectorAll('#bk-t tbody tr').length, 1); $('#bk-st').value = ''; $('#bk-st').dispatchEvent(new w.Event('change')); await tick();
  w.document.querySelector('[data-bc]').click(); await tick(); assert.equal($('#gcf').hasAttribute('open'), true); $('#gcy').click(); await tick(150);
  assert.match($('#bk-sum').textContent, /Cancelled\s*2/);
  w.document.querySelector('[data-bv]').click(); assert.match($('#gvb').textContent, /not generated \(live mode only\)/);
  w.location.hash = '#/availability'; await tick(150); assert.equal(w.document.querySelectorAll('[data-en]').length, 7);
  $('[data-en="6"]').checked = false; $('#av-len').value = '60'; submit($('#av-form')); await tick(150);
  const cfg = JSON.parse(w.localStorage.getItem('mbu_bk_hours')); assert.equal(cfg.find((h) => h.weekday === 6).enabled, false); assert.equal(JSON.parse(w.localStorage.getItem('mbu_bk_settings')).slotMinutes, 60);
  $('[data-st="1"]').value = '20:00'; submit($('#av-form')); await tick(); assert.match($('#av-msg').textContent, /end time must be after start/);
  $('#ex-add').click(); $('#g-date').value = '2027-02-01'; submit($('#gdf')); await tick(150); assert.equal(JSON.parse(w.localStorage.getItem('mbu_bk_exceptions')).length, 1); assert.match($('#av-host').textContent, /Whole day/);
  assert.deepEqual(errs, []);
});
